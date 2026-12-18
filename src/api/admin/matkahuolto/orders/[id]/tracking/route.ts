import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { MATKAHUOLTO_TRACKING_MODULE } from "../../../../../../modules/matkahuolto-tracking"
import { getPluginOptions } from "../../../../../../lib/plugin-options"
import { returnParcel } from "../../../../../../lib/returns/return-status"
import { codeDescription, shipmentStatus, type StatusEvent, type TrackingStatus } from "../../../../../../lib/tracking/status"
import { findOpenShipments, syncShipments, trackingSyncDeps } from "../../../../../../lib/tracking/sync"

type FulfillmentRecord = {
  id: string
  provider_id?: string | null
  data?: Record<string, unknown> | null
  delivered_at?: unknown
  canceled_at?: unknown
}

type EventRow = StatusEvent & { fulfillment_id: string; created_at: Date | string }

export type TrackingShipmentEntry = {
  fulfillment_id: string
  shipment_number: string
  parcel_count: number
  status: TrackingStatus | null
  delivered: boolean
  canceled: boolean
  last_updated_at?: string
  events: {
    code: string
    description: string
    status: TrackingStatus | null
    occurred_at: string
    place: string | null
    parcel_number: string | null
    stored_until: string | null
  }[]
}

const iso = (value: Date | string | null | undefined) => (value ? new Date(value).toISOString() : null)

/** The order's outgoing Matkahuolto fulfillments that have a shipment number. */
async function orderShipments(req: MedusaRequest) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "order",
    fields: ["id", "fulfillments.id", "fulfillments.provider_id", "fulfillments.data", "fulfillments.delivered_at", "fulfillments.canceled_at"],
    filters: { id: req.params.id },
  })
  const fulfillments = ((data[0] as { fulfillments?: FulfillmentRecord[] | null } | undefined)?.fulfillments ?? []).filter(
    (f) =>
      /^matkahuolto_/.test(f.provider_id ?? "") &&
      typeof (f.data?.matkahuolto as { shipment_number?: unknown } | undefined)?.shipment_number === "string" &&
      returnParcel(f) === null
  )
  return fulfillments
}

async function trackingBody(req: MedusaRequest, fulfillments: FulfillmentRecord[]) {
  const configured = Boolean(getPluginOptions(req.scope).tracking)
  if (fulfillments.length === 0) return { configured, shipments: [] }

  const tracking = req.scope.resolve(MATKAHUOLTO_TRACKING_MODULE) as {
    listTrackingEvents(filter: Record<string, unknown>, config: Record<string, unknown>): Promise<EventRow[]>
  }
  const rows = await tracking.listTrackingEvents(
    { fulfillment_id: fulfillments.map((f) => f.id) },
    { order: { occurred_at: "DESC" } }
  )

  const shipments: TrackingShipmentEntry[] = fulfillments.map((f) => {
    const booked = f.data?.matkahuolto as { shipment_number: string; parcel_count?: unknown }
    const count = Number(booked.parcel_count)
    const parcelCount = Number.isInteger(count) && count > 0 ? count : 1
    const events = rows
      .filter((e) => e.fulfillment_id === f.id)
      .sort((a, b) => new Date(b.occurred_at).getTime() - new Date(a.occurred_at).getTime())
    const newest = events.reduce<Date | null>((latest, e) => {
      const created = new Date(e.created_at)
      return !latest || created > latest ? created : latest
    }, null)
    const { status } = shipmentStatus(
      events.map((e) => ({ ...e, occurred_at: new Date(e.occurred_at), stored_until: e.stored_until ? new Date(e.stored_until) : null })),
      parcelCount
    )
    return {
      fulfillment_id: f.id,
      shipment_number: booked.shipment_number,
      parcel_count: parcelCount,
      status,
      delivered: Boolean(f.delivered_at),
      canceled: Boolean(f.canceled_at),
      ...(newest ? { last_updated_at: newest.toISOString() } : {}),
      events: events.map((e) => ({
        code: e.code,
        description: codeDescription(e.code),
        status: e.status,
        occurred_at: iso(e.occurred_at) as string,
        place: e.place ?? null,
        parcel_number: e.parcel_number ?? null,
        stored_until: iso(e.stored_until),
      })),
    }
  })
  return { configured, shipments }
}

/** The order's Matkahuolto shipments and their tracking events, for the order page. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.json(await trackingBody(req, await orderShipments(req)))
}

/** "Check now": looks up the order's open shipments straight away, then returns the same as GET. */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const options = getPluginOptions(req.scope)
  if (!options.tracking) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Tracking isn't set up: add the tracking username and password to the Matkahuolto plugin's options"
    )
  }

  const fulfillments = await orderShipments(req)
  if (fulfillments.length > 0) {
    const deps = trackingSyncDeps(req.scope, { ...options, tracking: options.tracking })
    const open = await findOpenShipments(deps, { fulfillmentIds: fulfillments.map((f) => f.id) })
    const result = await syncShipments(open, deps)
    if (result.auth_failed) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Matkahuolto refused the tracking username and password")
    }
  }
  // Read again: the sync may have marked a fulfillment delivered.
  res.json(await trackingBody(req, await orderShipments(req)))
}
