import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import { getMatkahuoltoApi } from "../matkahuolto-api"
import type { BookingOptions, MatkahuoltoOptions } from "../options"
import { getPluginOptions } from "../plugin-options"
import { ShipmentClient } from "../shipments/client"
import { storeLabel } from "../shipments/labels"
import { buildReturnRequest, shipmentWeightKg, type Receiver } from "../shipments/request"

/** Emitted when a return parcel is booked, so a notification setup can send the customer the code. */
export const RETURN_BOOKED_EVENT = "matkahuolto.return_booked"

export type ReturnBookedEventData = {
  order_id: string
  return_id: string
  fulfillment_id: string
  shipment_number: string
  activation_code: string | null
}

export type ReturnBookingStatus = "pending" | "booked" | "failed" | "not_supported"

export type ReturnBooking = {
  fulfillment_id: string
  status: Exclude<ReturnBookingStatus, "pending">
  error?: string
}

type Data = Record<string, unknown>

export type ReturnBookingDeps = {
  query: { graph(input: { entity: string; fields: string[]; filters: Record<string, unknown> }): Promise<{ data: unknown[] }> }
  fulfillments: {
    retrieveFulfillment(id: string): Promise<{ id: string; data?: Data | null }>
    updateFulfillment(id: string, input: { data: Data }): Promise<unknown>
  }
  files: Parameters<typeof storeLabel>[1]["files"]
  locking: { execute<T>(keys: string, job: () => Promise<T>, args?: { timeout?: number; expire?: number }): Promise<T> }
  events: { emit(message: { name: string; data: ReturnBookedEventData }): Promise<unknown> }
  shipments: Pick<ShipmentClient, "book">
  options: MatkahuoltoOptions
  logger?: Pick<Logger, "error" | "info">
}

const MATKAHUOLTO_PROVIDER = /^matkahuolto_/

// Booking may take up to a minute, so the lock waits and lives longer than that.
const LOCK = { timeout: 90, expire: 120 }

const RETURN_FIELDS = [
  "id",
  "order_id",
  "claim_id",
  "exchange_id",
  "items.item_id",
  "items.quantity",
  "fulfillments.id",
  "fulfillments.provider_id",
  "fulfillments.data",
  "fulfillments.canceled_at",
  "fulfillments.delivery_address.*",
]

// Read on its own: Medusa fails to load an order's items through a return.
const ORDER_FIELDS = [
  "id",
  "display_id",
  "email",
  "shipping_address.*",
  "items.id",
  "items.title",
  "items.product_title",
  "items.variant.weight",
]

type Address = {
  first_name?: string | null
  last_name?: string | null
  company?: string | null
  address_1?: string | null
  address_2?: string | null
  postal_code?: string | null
  city?: string | null
  country_code?: string | null
  phone?: string | null
}

type ReturnRecord = {
  id: string
  order_id: string
  claim_id?: string | null
  exchange_id?: string | null
  items?: { item_id: string; quantity: unknown }[] | null
  fulfillments?: {
    id: string
    provider_id?: string | null
    data?: Data | null
    canceled_at?: unknown
    delivery_address?: Address | null
  }[] | null
  order?: {
    id: string
    display_id?: number | string | null
    email?: string | null
    shipping_address?: Address | null
    items?: NonNullable<Parameters<typeof shipmentWeightKg>[1]>["items"]
  } | null
}

/** The booking state the plugin keeps on a return fulfillment, or undefined if it keeps none. */
export function returnBookingStatus(data: Data | null | undefined): ReturnBookingStatus | undefined {
  const state = data?.matkahuolto_return as { status?: unknown } | undefined
  const status = state?.status
  return status === "pending" || status === "booked" || status === "failed" || status === "not_supported"
    ? status
    : undefined
}

/**
 * Books a Matkahuolto return parcel for each of the return's Matkahuolto fulfillments that is
 * waiting for one (pending, or failed before). Never throws for a failed booking: it saves why on
 * the fulfillment, where the admin shows it with "Book again".
 *
 * Returns what it did per fulfillment, or null when the return is unknown or has no Matkahuolto
 * fulfillment.
 */
export async function bookReturn(returnId: string, deps: ReturnBookingDeps): Promise<ReturnBooking[] | null> {
  const booking = deps.options.booking
  if (!booking) return []

  const { data } = await deps.query.graph({ entity: "return", fields: RETURN_FIELDS, filters: { id: returnId } })
  const record = data[0] as ReturnRecord | undefined
  const ours = (record?.fulfillments ?? []).filter((f) => MATKAHUOLTO_PROVIDER.test(f.provider_id ?? ""))
  if (!record || ours.length === 0) return null
  if (!ours.some((f) => !f.canceled_at && waiting(f.data))) return []

  const { data: orders } = await deps.query.graph({ entity: "order", fields: ORDER_FIELDS, filters: { id: record.order_id } })
  record.order = (orders[0] as ReturnRecord["order"]) ?? null

  const results: ReturnBooking[] = []
  for (const fulfillment of ours) {
    if (fulfillment.canceled_at || !waiting(fulfillment.data)) continue
    const result = await deps.locking.execute(
      `matkahuolto-return:${fulfillment.id}`,
      () => bookOne(record, fulfillment, booking, deps),
      LOCK
    )
    if (result) results.push(result)
  }
  return results
}

function waiting(data: Data | null | undefined): boolean {
  const status = returnBookingStatus(data)
  return status === "pending" || status === "failed"
}

async function bookOne(
  record: ReturnRecord,
  fulfillment: NonNullable<ReturnRecord["fulfillments"]>[number],
  booking: BookingOptions,
  deps: ReturnBookingDeps
): Promise<ReturnBooking | undefined> {
  // Read again under the lock: a booking that ran meanwhile has changed it.
  const current = (await deps.fulfillments.retrieveFulfillment(fulfillment.id)).data ?? {}
  if (!waiting(current)) return undefined

  if (record.claim_id || record.exchange_id) {
    await deps.fulfillments.updateFulfillment(fulfillment.id, {
      data: { ...current, matkahuolto_return: { status: "not_supported" } },
    })
    return { fulfillment_id: fulfillment.id, status: "not_supported" }
  }

  let shipment
  try {
    shipment = await deps.shipments.book(
      buildReturnRequest({
        booking,
        customer: returnSender(record.order),
        shop: shopAddress(fulfillment.delivery_address, booking),
        reference: record.order?.display_id == null ? "" : String(record.order.display_id),
        weightKg: shipmentWeightKg(
          (record.items ?? []).map((item) => ({ line_item_id: item.item_id, quantity: item.quantity })),
          record.order ?? undefined,
          booking.weightUnit
        ),
      })
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    deps.logger?.error(`Matkahuolto: could not book the return parcel of return ${record.id}: ${message}`)
    await deps.fulfillments.updateFulfillment(fulfillment.id, {
      data: { ...withoutBookingState(current), matkahuolto_return: { status: "failed", error: message } },
    })
    return { fulfillment_id: fulfillment.id, status: "failed", error: message }
  }

  // Saved before the label is moved, so the booking is never lost if storing the label fails.
  const bookedData: Data = {
    ...withoutBookingState(current),
    matkahuolto_return: { status: "booked" },
    matkahuolto: {
      shipment_number: shipment.shipmentNumber,
      parcel_numbers: shipment.parcelNumbers,
      activation_code: shipment.activationCode,
    },
    matkahuolto_label_pdf: shipment.label
      ? { file_name: shipment.label.fileName, base64: shipment.label.base64 }
      : null,
  }
  await deps.fulfillments.updateFulfillment(fulfillment.id, { data: bookedData })
  try {
    await storeLabel({ id: fulfillment.id, data: bookedData }, { files: deps.files, fulfillments: deps.fulfillments })
  } catch (error) {
    deps.logger?.error(
      `Matkahuolto: return parcel ${shipment.shipmentNumber} is booked, but its label could not be stored: ${
        error instanceof Error ? error.message : String(error)
      }`
    )
  }

  await deps.events.emit({
    name: RETURN_BOOKED_EVENT,
    data: {
      order_id: record.order_id,
      return_id: record.id,
      fulfillment_id: fulfillment.id,
      shipment_number: shipment.shipmentNumber,
      activation_code: shipment.activationCode,
    },
  })
  return { fulfillment_id: fulfillment.id, status: "booked" }
}

function withoutBookingState(data: Data): Data {
  const { matkahuolto_return: _state, ...rest } = data
  return rest
}

/** The customer, from the order's shipping address: Matkahuolto needs the sender's address. */
export function returnSender(
  order: { email?: string | null; shipping_address?: Address | null } | null | undefined
): Receiver {
  const address = order?.shipping_address
  if (!address?.address_1 || !address.postal_code || !address.city) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The order has no complete shipping address, which Matkahuolto needs as the return parcel's sender"
    )
  }
  return {
    name: [address.first_name, address.last_name].filter(Boolean).join(" ").trim() || address.company || "",
    phone: address.phone ?? undefined,
    email: order?.email ?? undefined,
    address: {
      street: [address.address_1, address.address_2].filter(Boolean).join(" "),
      postalCode: address.postal_code,
      city: address.city,
      country: address.country_code || "FI",
    },
  }
}

/** Where the parcel goes: the return's stock location, or the shop's own address if it has none. */
function shopAddress(location: Address | null | undefined, booking: BookingOptions): Receiver["address"] {
  if (location?.address_1 && location.postal_code && location.city) {
    return {
      street: [location.address_1, location.address_2].filter(Boolean).join(" "),
      postalCode: location.postal_code,
      city: location.city,
      country: location.country_code || booking.sender.country,
    }
  }
  return {
    street: booking.sender.streetAddress,
    postalCode: booking.sender.postalCode,
    city: booking.sender.city,
    country: booking.sender.country,
  }
}

/** The booking's services, taken from a Medusa container (a subscriber's or an API route's). */
export function returnBookingDeps(container: { resolve(key: string): any }): ReturnBookingDeps {
  const options = getPluginOptions(container)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  return {
    query: container.resolve(ContainerRegistrationKeys.QUERY),
    fulfillments: container.resolve(Modules.FULFILLMENT),
    files: container.resolve(Modules.FILE),
    locking: container.resolve(Modules.LOCKING),
    events: container.resolve(Modules.EVENT_BUS),
    shipments: new ShipmentClient({ api: getMatkahuoltoApi(options), logger }),
    options,
    logger,
  }
}
