// Pure: no Medusa imports, so the admin can use it too.

export type TrackingStatus =
  | "registered"
  | "in_transit"
  | "delivery_failed"
  | "ready_for_pickup"
  | "delivered"
  | "returned"
  | "cancelled"

const CODES: Record<string, { status: TrackingStatus | null; description: string }> = {
  "02": { status: "registered", description: "Sender's shipment details received" },
  "08": { status: "in_transit", description: "Picked up from the sender" },
  "10": { status: "in_transit", description: "Left at the sender's drop-off point" },
  "12": { status: "in_transit", description: "Combined with other parcels for transport" },
  "15": { status: "in_transit", description: "Accepted for transport" },
  "25": { status: "in_transit", description: "On its way between terminals" },
  "35": { status: "in_transit", description: "Arriving at the sorting terminal" },
  "40": { status: "in_transit", description: "Waiting to go out for delivery" },
  "41": { status: "in_transit", description: "Waiting to go to the pickup point" },
  "45": { status: "in_transit", description: "Out for delivery" },
  "46": { status: "in_transit", description: "On its way to the pickup point" },
  "47": { status: "in_transit", description: "Handed over to the pickup point" },
  "48": { status: "in_transit", description: "Arrived at the pickup point" },
  "50": { status: "ready_for_pickup", description: "Ready to be collected" },
  "55": { status: "ready_for_pickup", description: "Recipient told it's ready (first notice)" },
  "56": { status: "ready_for_pickup", description: "Recipient told it's ready (second notice)" },
  "57": { status: "ready_for_pickup", description: "Recipient told it's ready (by hand)" },
  "60": { status: "delivered", description: "Collected by or delivered to the recipient" },
  "61": { status: "delivered", description: "Collected on the recipient's behalf" },
  "62": { status: "cancelled", description: "Delivery cancelled" },
  "65": { status: null, description: "Cash on delivery paid to the sender" },
  "70": { status: "returned", description: "Not collected; returned to the sender" },
  "97": { status: "delivery_failed", description: "Delivery failed; moved to the branch office" },
}

/** The status an event code moves a parcel to, or null for codes that don't change it. */
export function statusForCode(code: string): TrackingStatus | null {
  return CODES[code]?.status ?? null
}

/** A short English description of an event code, for the admin. */
export function codeDescription(code: string): string {
  return CODES[code]?.description ?? `Event ${code}`
}

const RANK: Record<TrackingStatus, number> = {
  registered: 0,
  in_transit: 1,
  delivery_failed: 2,
  ready_for_pickup: 3,
  delivered: 4,
  returned: 5,
  cancelled: 5,
}

/** How far along a status is; null (no events yet) is lowest. */
export function statusRank(status: TrackingStatus | null): number {
  return status === null ? -1 : RANK[status]
}

/** Statuses after which a shipment no longer changes. */
export function isFinalStatus(status: TrackingStatus): boolean {
  return status === "delivered" || status === "returned" || status === "cancelled"
}

/** Returned or cancelled: decides the whole shipment, whichever parcel it's about. */
function isOutcome(status: TrackingStatus | null): boolean {
  return status === "returned" || status === "cancelled"
}

export type StatusEvent = {
  parcel_number: string | null
  status: TrackingStatus | null
  occurred_at: Date
  code: string
  place: string | null
  stored_until: Date | null
}

export type ShipmentStatus = { status: TrackingStatus | null; event: StatusEvent | null; storedUntil: Date | null }

/**
 * A shipment's status from its events: each parcel takes its latest mapped event, and the shipment
 * is as far along as its slowest parcel. It can't be ready or delivered until events have been seen
 * for all `parcelCount` parcels. A returned or cancelled parcel decides the whole shipment. Events
 * without a parcel number count as one parcel only when no event names a parcel.
 */
export function shipmentStatus(events: StatusEvent[], parcelCount: number): ShipmentStatus {
  const latest = new Map<string, StatusEvent>()
  // An event without a parcel number is about the shipment as a whole. Once events name parcels,
  // it says nothing about any one of them, so it neither holds a parcel back nor stands in for one.
  const named = events.some((e) => e.status !== null && e.parcel_number)
  const ordered = events
    .map((event, index) => ({ event, index }))
    .filter(({ event }) => event.status !== null && (!named || event.parcel_number || isOutcome(event.status)))
    .sort((a, b) => a.event.occurred_at.getTime() - b.event.occurred_at.getTime() || a.index - b.index)
  for (const { event } of ordered) latest.set(event.parcel_number ?? "", event)

  const parcels = [...latest.values()]
  if (parcels.length === 0) return { status: null, event: null, storedUntil: null }

  const newest = (list: StatusEvent[]) =>
    list.reduce((a, b) => (b.occurred_at.getTime() >= a.occurred_at.getTime() ? b : a))

  const outcomes = parcels.filter((e) => isOutcome(e.status))
  if (outcomes.length > 0) {
    const event = newest(outcomes)
    return { status: event.status, event, storedUntil: null }
  }

  const lowest = Math.min(...parcels.map((e) => statusRank(e.status)))
  let status = parcels.find((e) => statusRank(e.status) === lowest)!.status as TrackingStatus
  let event = newest(parcels.filter((e) => statusRank(e.status) === lowest))

  if (latest.size < Math.max(1, parcelCount) && statusRank(status) > statusRank("in_transit")) {
    status = "in_transit"
    event = newest(parcels)
  }

  const ready = parcels.filter((e) => e.status === "ready_for_pickup" && e.stored_until)
  const storedUntil =
    status === "ready_for_pickup" && ready.length > 0
      ? new Date(Math.min(...ready.map((e) => e.stored_until!.getTime())))
      : null

  return { status, event, storedUntil }
}
