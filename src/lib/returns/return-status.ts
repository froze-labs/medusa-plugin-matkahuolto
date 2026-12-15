import { returnBookingStatus, type ReturnBookingStatus } from "./book-return"

export type ReturnParcel = {
  fulfillment_id: string
  status: ReturnBookingStatus | "not_booked"
  error?: string
  shipment_number?: string
  activation_code?: string
  has_label: boolean
}

/**
 * What the plugin knows of a return fulfillment's Matkahuolto return parcel, or null if the
 * fulfillment isn't one. `not_booked` is a return recorded while the plugin didn't book parcels.
 */
export function returnParcel(fulfillment: { id: string; data?: Record<string, unknown> | null }): ReturnParcel | null {
  const data = fulfillment.data ?? {}
  const status = returnBookingStatus(data)
  if (!status) {
    return data.booked_with_matkahuolto === false
      ? { fulfillment_id: fulfillment.id, status: "not_booked", has_label: false }
      : null
  }

  const state = data.matkahuolto_return as { error?: unknown }
  const booked = (data.matkahuolto ?? {}) as Record<string, unknown>
  return {
    fulfillment_id: fulfillment.id,
    status,
    ...(status === "failed" && typeof state.error === "string" ? { error: state.error } : {}),
    ...(text(booked.shipment_number) ? { shipment_number: booked.shipment_number } : {}),
    ...(text(booked.activation_code) ? { activation_code: booked.activation_code } : {}),
    has_label: text(booked.label_file_id),
  }
}

function text(value: unknown): value is string {
  return typeof value === "string" && value !== ""
}
