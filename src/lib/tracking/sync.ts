import type { Logger, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { markOrderFulfillmentAsDeliveredWorkflow } from "@medusajs/medusa/core-flows"
import { MATKAHUOLTO_TRACKING_MODULE } from "../../modules/matkahuolto-tracking"
import type MatkahuoltoTrackingModuleService from "../../modules/matkahuolto-tracking/service"
import type { MatkahuoltoOptions } from "../options"
import { returnParcel } from "../returns/return-status"
import { MatkahuoltoTrackingClient, TRACKING_BATCH_SIZE, TrackingAuthError, type ParsedTrackingEvent } from "./client"
import { shipmentStatus, statusForCode, statusRank, type StatusEvent, type TrackingStatus } from "./status"

/** Shipments booked longer ago than this are no longer looked up. */
export const TRACKING_WINDOW_DAYS = 60

export function shipmentEventName(status: TrackingStatus): string {
  return `matkahuolto.shipment_${status}`
}

/** The data of a `matkahuolto.shipment_<status>` event. */
export type ShipmentStatusEventData = {
  order_id: string
  fulfillment_id: string
  shipment_number: string
  status: TrackingStatus
  code: string
  occurred_at: string
  parcel_count: number
  /** The pickup point's name, for `ready_for_pickup`. */
  place?: string
  /** The earliest date a parcel is held at the pickup point until, for `ready_for_pickup`. */
  stored_until?: string
}

/** An outgoing Matkahuolto shipment that isn't delivered or cancelled in Medusa. */
export type OpenShipment = {
  fulfillment_id: string
  order_id: string
  order_canceled: boolean
  shipment_number: string
  parcel_count: number
}

type Graph = {
  graph(input: { entity: string; fields: string[]; filters?: Record<string, unknown> }): Promise<{ data: unknown[] }>
}

export type TrackingSyncDeps = {
  query: Graph
  tracking: Pick<
    MatkahuoltoTrackingModuleService,
    "saveNewEvents" | "listTrackingEvents" | "listTrackingShipments" | "createTrackingShipments" | "updateTrackingShipments"
  >
  client: Pick<MatkahuoltoTrackingClient, "track">
  markDelivered(orderId: string, fulfillmentId: string): Promise<void>
  events: { emit(message: { name: string; data: ShipmentStatusEventData }): Promise<unknown> }
  logger: Pick<Logger, "info" | "warn" | "error">
  now?: () => Date
}

export type SyncResult = {
  looked_up: number
  new_events: number
  delivered: number
  announced: number
  failed_batches: number
  /** Shipments whose events couldn't be saved or acted on; the rest of the run went on. */
  failed_shipments: number
  auth_failed: boolean
}

type FulfillmentRecord = {
  id: string
  provider_id?: string | null
  data?: Record<string, unknown> | null
  order?: { id: string; status?: string | null } | null
}

const MATKAHUOLTO_PROVIDER = /^matkahuolto_/

/**
 * Outgoing Matkahuolto fulfillments booked in the last {@link TRACKING_WINDOW_DAYS} days that Medusa
 * hasn't marked delivered or cancelled. Return fulfillments are left out.
 */
export async function findOpenShipments(
  deps: Pick<TrackingSyncDeps, "query" | "now">,
  filter: { fulfillmentIds?: string[] } = {}
): Promise<OpenShipment[]> {
  const now = (deps.now ?? (() => new Date()))()
  const since = new Date(now.getTime() - TRACKING_WINDOW_DAYS * 24 * 60 * 60 * 1000)
  const { data } = await deps.query.graph({
    entity: "fulfillment",
    fields: ["id", "provider_id", "data", "created_at", "order.id", "order.status"],
    filters: {
      ...(filter.fulfillmentIds ? { id: filter.fulfillmentIds } : {}),
      delivered_at: null,
      canceled_at: null,
      created_at: { $gte: since },
    },
  })

  return (data as FulfillmentRecord[]).flatMap((f) => {
    const booked = (f.data?.matkahuolto ?? {}) as { shipment_number?: unknown; parcel_count?: unknown }
    if (
      !MATKAHUOLTO_PROVIDER.test(f.provider_id ?? "") ||
      typeof booked.shipment_number !== "string" ||
      booked.shipment_number === "" ||
      returnParcel(f) !== null ||
      !f.order?.id
    ) {
      return []
    }
    const count = Number(booked.parcel_count)
    return [
      {
        fulfillment_id: f.id,
        order_id: f.order.id,
        order_canceled: f.order.status === "canceled",
        shipment_number: booked.shipment_number,
        parcel_count: Number.isInteger(count) && count > 0 ? count : 1,
      },
    ]
  })
}

type ShipmentRow = { id: string; fulfillment_id: string; announced_status?: string | null; stopped_reason?: string | null }

/**
 * Looks up the shipments' tracking events, saves new ones, marks fully collected shipments
 * delivered and announces each shipment's status when it rises above what was announced before.
 */
export async function syncShipments(shipments: OpenShipment[], deps: TrackingSyncDeps): Promise<SyncResult> {
  const result: SyncResult = { looked_up: 0, new_events: 0, delivered: 0, announced: 0, failed_batches: 0, failed_shipments: 0, auth_failed: false }
  if (shipments.length === 0) return result

  const rows = new Map<string, ShipmentRow>()
  for (const row of (await deps.tracking.listTrackingShipments({
    fulfillment_id: shipments.map((s) => s.fulfillment_id),
  })) as ShipmentRow[]) {
    rows.set(row.fulfillment_id, row)
  }
  const pending = shipments.filter((s) => {
    const row = rows.get(s.fulfillment_id)
    return !row?.stopped_reason && row?.announced_status !== "returned" && row?.announced_status !== "cancelled"
  })

  for (let i = 0; i < pending.length; i += TRACKING_BATCH_SIZE) {
    const batch = pending.slice(i, i + TRACKING_BATCH_SIZE)
    const numbers = batch.map((s) => s.shipment_number)

    let found: ParsedTrackingEvent[]
    try {
      found = await deps.client.track(numbers)
    } catch (error) {
      if (error instanceof TrackingAuthError) {
        deps.logger.error(
          "Matkahuolto refused the tracking username and password; tracking stopped for this run. " +
            "Check the plugin's tracking options."
        )
        result.auth_failed = true
        return result
      }
      deps.logger.error(
        `Matkahuolto: tracking lookup failed for ${numbers.join(", ")}: ${error instanceof Error ? error.message : String(error)}`
      )
      result.failed_batches++
      continue
    }
    result.looked_up += batch.length

    const byNumber = new Map(batch.map((s) => [s.shipment_number, [] as ParsedTrackingEvent[]]))
    for (const event of found) {
      const list = event.shipmentNumber ? byNumber.get(event.shipmentNumber) : undefined
      if (!list) {
        deps.logger.warn(
          `Matkahuolto: ignored a tracking event for ${event.shipmentNumber ?? "an unknown shipment"}, which wasn't looked up`
        )
        continue
      }
      list.push(event)
    }

    for (const shipment of batch) {
      try {
        const events = byNumber.get(shipment.shipment_number) ?? []
        if (events.length > 0) {
          result.new_events += await deps.tracking.saveNewEvents(shipment.fulfillment_id, events, statusForCode)
        }
        await settle(shipment, rows, deps, result)
      } catch (error) {
        deps.logger.error(
          `Matkahuolto: tracking update failed for shipment ${shipment.shipment_number}: ${
            error instanceof Error ? error.message : String(error)
          }`
        )
        result.failed_shipments++
      }
    }
  }
  return result
}

/** Marks the shipment delivered and announces its status, as its stored events say. */
async function settle(
  shipment: OpenShipment,
  rows: Map<string, ShipmentRow>,
  deps: TrackingSyncDeps,
  result: SyncResult
): Promise<void> {
  const stored = (await deps.tracking.listTrackingEvents({ fulfillment_id: shipment.fulfillment_id })) as unknown as StatusEvent[]
  const { status, event, storedUntil } = shipmentStatus(
    stored.map((e) => ({ ...e, occurred_at: new Date(e.occurred_at), stored_until: e.stored_until ? new Date(e.stored_until) : null })),
    shipment.parcel_count
  )
  if (!status || !event) return

  const save = async (data: { announced_status?: string; stopped_reason?: string }) => {
    let row = rows.get(shipment.fulfillment_id)
    if (!row) {
      try {
        const created = (await deps.tracking.createTrackingShipments({
          fulfillment_id: shipment.fulfillment_id,
          shipment_number: shipment.shipment_number,
          ...data,
        })) as unknown as ShipmentRow
        rows.set(shipment.fulfillment_id, created)
        return
      } catch (error) {
        // Another run may have created the row meanwhile: update that one.
        const [existing] = (await deps.tracking.listTrackingShipments({
          fulfillment_id: shipment.fulfillment_id,
        })) as ShipmentRow[]
        if (!existing) throw error
        row = existing
      }
    }
    const saved = (await deps.tracking.updateTrackingShipments({ id: row.id, ...data })) as unknown as ShipmentRow
    rows.set(shipment.fulfillment_id, { ...row, ...saved })
  }

  if (status === "delivered") {
    if (shipment.order_canceled) {
      deps.logger.warn(
        `Matkahuolto: shipment ${shipment.shipment_number} was delivered, but order ${shipment.order_id} is cancelled; ` +
          "it is no longer tracked"
      )
      await save({ stopped_reason: "order_canceled" })
      return
    }
    try {
      await deps.markDelivered(shipment.order_id, shipment.fulfillment_id)
      result.delivered++
    } catch (error) {
      // The fulfillment stays open, so the next run tries again.
      deps.logger.error(
        `Matkahuolto: could not mark shipment ${shipment.shipment_number} delivered: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  const announced = (rows.get(shipment.fulfillment_id)?.announced_status ?? null) as TrackingStatus | null
  if (statusRank(status) <= statusRank(announced)) return

  await deps.events.emit({
    name: shipmentEventName(status),
    data: {
      order_id: shipment.order_id,
      fulfillment_id: shipment.fulfillment_id,
      shipment_number: shipment.shipment_number,
      status,
      code: event.code,
      occurred_at: event.occurred_at.toISOString(),
      parcel_count: shipment.parcel_count,
      ...(status === "ready_for_pickup" && event.place ? { place: event.place } : {}),
      ...(storedUntil ? { stored_until: storedUntil.toISOString() } : {}),
    },
  })
  await save({ announced_status: status })
  result.announced++
}

/** The sync's dependencies, from the Medusa container. */
export function trackingSyncDeps(
  container: MedusaContainer,
  options: MatkahuoltoOptions & { tracking: NonNullable<MatkahuoltoOptions["tracking"]> }
): TrackingSyncDeps {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER) as Logger
  return {
    query: container.resolve(ContainerRegistrationKeys.QUERY) as unknown as Graph,
    tracking: container.resolve(MATKAHUOLTO_TRACKING_MODULE) as MatkahuoltoTrackingModuleService,
    client: new MatkahuoltoTrackingClient({
      environment: options.environment,
      username: options.tracking.username,
      password: options.tracking.password,
      logger,
    }),
    markDelivered: async (orderId, fulfillmentId) => {
      await markOrderFulfillmentAsDeliveredWorkflow(container).run({ input: { orderId, fulfillmentId } })
    },
    events: container.resolve(Modules.EVENT_BUS) as TrackingSyncDeps["events"],
    logger,
  }
}
