/** How many days back the labels page lists shipments. */
export const LABEL_LIST_DAYS = 30
/** The most labels one combined PDF holds. */
export const MAX_LABELS_PER_PDF = 100

/** A booked outgoing shipment, as the labels page lists it. */
export type LabelRow = {
  fulfillment_id: string
  order_id: string
  display_id: number
  customer_name: string | null
  shipment_number: string
  booked_at: string
  printed_at: string | null
  has_label: boolean
}

export type LabelFilter = { printed: "false" | "all" }

/** The fulfillment fields {@link toLabelRow} reads, with the fulfillment's order. */
export const LABEL_FULFILLMENT_FIELDS = [
  "id",
  "provider_id",
  "created_at",
  "canceled_at",
  "data",
  "order.id",
  "order.display_id",
  "order.shipping_address.first_name",
  "order.shipping_address.last_name",
]

type Fulfillment = {
  id: string
  provider_id?: string | null
  created_at?: string | Date | null
  canceled_at?: string | Date | null
  data?: Record<string, unknown> | null
  order?: {
    id: string
    display_id: number
    shipping_address?: { first_name?: string | null; last_name?: string | null } | null
  } | null
}

const isText = (value: unknown): value is string => typeof value === "string" && value !== ""
const iso = (value: string | Date | null | undefined) => (value instanceof Date ? value.toISOString() : (value ?? ""))

/**
 * The row for a booked outgoing Matkahuolto shipment, or null for anything else: a cancelled
 * fulfillment, another provider's, a return parcel, or one not booked with Matkahuolto.
 */
export function toLabelRow(fulfillment: Fulfillment): LabelRow | null {
  const data = fulfillment.data ?? {}
  const booked = data.matkahuolto as Record<string, unknown> | undefined
  const order = fulfillment.order
  if (
    fulfillment.canceled_at ||
    !fulfillment.provider_id?.startsWith("matkahuolto_") ||
    !order ||
    data.matkahuolto_return ||
    typeof booked !== "object" ||
    booked === null ||
    !isText(booked.shipment_number)
  ) {
    return null
  }

  const address = order.shipping_address
  const name = [address?.first_name, address?.last_name].filter(isText).join(" ")
  return {
    fulfillment_id: fulfillment.id,
    order_id: order.id,
    display_id: order.display_id,
    customer_name: name || null,
    shipment_number: booked.shipment_number,
    booked_at: iso(fulfillment.created_at),
    printed_at: isText(booked.label_printed_at) ? booked.label_printed_at : null,
    has_label: isText(booked.label_file_id),
  }
}

/** The rows of the given fulfillments, newest first. */
export function labelRows(fulfillments: Fulfillment[], filter: LabelFilter): LabelRow[] {
  return fulfillments
    .map(toLabelRow)
    .filter((row): row is LabelRow => row !== null)
    .filter((row) => filter.printed === "all" || row.printed_at === null)
    .sort((a, b) => b.booked_at.localeCompare(a.booked_at))
}
