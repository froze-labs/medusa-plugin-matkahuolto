import type { TrackingStatus } from "../../lib/tracking/status"

export type { TrackingStatus }

/** A shipment as GET /admin/matkahuolto/orders/:id/tracking lists it. */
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

export type TrackingBody = { configured: boolean; shipments: TrackingShipmentEntry[] }

const LABELS: Record<TrackingStatus, string> = {
  registered: "Registered",
  in_transit: "In transit",
  delivery_failed: "Delivery failed",
  ready_for_pickup: "Ready for pickup",
  delivered: "Delivered",
  returned: "Returned to sender",
  cancelled: "Cancelled",
}

export function trackingStatusLabel(status: TrackingStatus | null): string {
  return status ? LABELS[status] : "Waiting for first event"
}

export function trackingBadgeColor(status: TrackingStatus | null): "green" | "blue" | "orange" | "red" | "grey" {
  switch (status) {
    case "delivered":
      return "green"
    case "ready_for_pickup":
      return "blue"
    case "delivery_failed":
    case "returned":
    case "cancelled":
      return "red"
    case "in_transit":
    case "registered":
      return "orange"
    default:
      return "grey"
  }
}

/** The shipments to show: a cancelled fulfillment's booking was deleted, so it has nothing to track. */
export function visibleShipments(shipments: TrackingShipmentEntry[]): TrackingShipmentEntry[] {
  return shipments.filter((shipment) => !shipment.canceled)
}
