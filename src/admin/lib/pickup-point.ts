import { methodProduct, OUTGOING_PRODUCTS, type OutgoingProduct } from "../../lib/shipments/products"
export type OrderPickupPoint = {
  id: string
  name: string
  type: string
  street: string
  postalCode: string
  city: string
  /** Opening hours by day, in week order. Empty when Matkahuolto gave none. */
  openingHours: { day: string; hours: string }[]
}

type ShippingMethodLike = { data?: Record<string, unknown> | null }

const TYPE_LABELS: Record<string, string> = {
  parcel_point: "Parcel point",
  parcel_locker: "Parcel locker",
}

const DAYS: Record<string, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
}
const DAY_ORDER = Object.keys(DAYS)

/** Pickup points the provider stored on the order's shipping methods at checkout. */
export function pickupPointsFromOrder(order: {
  shipping_methods?: ShippingMethodLike[] | null
}): OrderPickupPoint[] {
  const points: OrderPickupPoint[] = []
  for (const method of order.shipping_methods ?? []) {
    const point = method.data?.pickup_point
    if (!isRecord(point) || typeof point.id !== "string") continue
    const address = isRecord(point.address) ? point.address : {}
    points.push({
      id: point.id,
      name: text(point.name),
      type: TYPE_LABELS[text(point.type)] ?? "Pickup point",
      street: text(address.street),
      postalCode: text(address.postal_code),
      city: text(address.city),
      openingHours: openingHours(point.opening_hours),
    })
  }
  return points
}

function openingHours(value: unknown): OrderPickupPoint["openingHours"] {
  if (!Array.isArray(value)) return []
  return value
    .filter(isRecord)
    .filter((entry) => DAYS[text(entry.day)] && text(entry.opens) && text(entry.closes))
    .sort((a, b) => DAY_ORDER.indexOf(text(a.day)) - DAY_ORDER.indexOf(text(b.day)))
    .map((entry) => ({
      day: DAYS[text(entry.day)],
      hours: `${text(entry.opens)}–${text(entry.closes)}`,
    }))
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function text(value: unknown): string {
  return typeof value === "string" ? value : ""
}

export type OrderShipment = {
  fulfillmentId: string
  shipmentNumber: string
  hasLabel: boolean
  canceled: boolean
  /** The additional services it was booked with. */
  services: string[]
}

type FulfillmentLike = {
  id: string
  canceled_at?: string | Date | null
  data?: Record<string, unknown> | null
}

/** Shipments the provider booked with Matkahuolto for the order's fulfillments. */
export function shipmentsFromOrder(order: { fulfillments?: FulfillmentLike[] | null }): OrderShipment[] {
  const shipments: OrderShipment[] = []
  for (const fulfillment of order.fulfillments ?? []) {
    const booked = fulfillment.data?.matkahuolto
    if (!isRecord(booked) || typeof booked.shipment_number !== "string") continue
    shipments.push({
      fulfillmentId: fulfillment.id,
      shipmentNumber: booked.shipment_number,
      hasLabel: typeof booked.label_file_id === "string" && booked.label_file_id !== "",
      canceled: Boolean(fulfillment.canceled_at),
      services: Array.isArray(booked.additional_services)
        ? booked.additional_services.filter((code): code is string => typeof code === "string")
        : [],
    })
  }
  return shipments
}

/** The order's Matkahuolto parcels that go to the shipping address rather than a pickup point. */
export function addressDeliveriesFromOrder(order: { shipping_methods?: ShippingMethodLike[] | null }): OutgoingProduct[] {
  return (order.shipping_methods ?? [])
    .map((method) => methodProduct(method.data))
    .filter((product): product is OutgoingProduct => product !== null && !OUTGOING_PRODUCTS[product].pickupPoint)
}

/**
 * The order card's heading: the first Matkahuolto parcel's name ("Matkahuolto pickup point" for a
 * pickup-point parcel), or "Matkahuolto shipments" when no shipping method names a parcel.
 */
export function orderCardHeading(order: { shipping_methods?: ShippingMethodLike[] | null }): string {
  const product = (order.shipping_methods ?? []).map((method) => methodProduct(method.data)).find((p) => p !== null)
  if (!product) return "Matkahuolto shipments"
  return product === "pickup_point_parcel" ? "Matkahuolto pickup point" : OUTGOING_PRODUCTS[product].name
}

/** Whether the order card shows the order's additional services: any Matkahuolto parcel the plugin can book. */
export function showsOrderServices(order: { shipping_methods?: ShippingMethodLike[] | null }): boolean {
  return (order.shipping_methods ?? []).some((method) => methodProduct(method.data) !== null)
}
