/** A Matkahuolto return parcel, as GET /admin/matkahuolto/orders/:id/returns lists it. */
export type ReturnParcelEntry = {
  return_id: string
  fulfillment_id: string
  status: "pending" | "booked" | "failed" | "not_supported" | "not_booked"
  error?: string
  shipment_number?: string
  activation_code?: string
  has_label: boolean
  canceled: boolean
  created_at?: string
}

/**
 * How long a new return parcel may take to book. Booking waits up to a minute for Matkahuolto and
 * may run in another process (Medusa's worker), so "Book again" before then could book twice.
 */
const BOOKING_GRACE_MS = 2 * 60 * 1000

/** What the merchant can do with a return parcel on the order page. */
export function returnActions(
  entry: ReturnParcelEntry,
  now: Date = new Date()
): { canBookAgain: boolean; canCancel: boolean; canDownload: boolean } {
  if (entry.canceled) return { canBookAgain: false, canCancel: false, canDownload: false }
  const created = entry.created_at ? Date.parse(entry.created_at) : NaN
  const stuck = entry.status === "pending" && !Number.isNaN(created) && now.getTime() - created > BOOKING_GRACE_MS
  return {
    canBookAgain: entry.status === "failed" || stuck,
    canCancel: true,
    canDownload: entry.status === "booked" && entry.has_label,
  }
}

/** The parcel's state in the merchant's words. */
export function returnStatusLabel(entry: ReturnParcelEntry): string {
  if (entry.canceled) return "Cancelled"
  switch (entry.status) {
    case "booked":
      return "Booked"
    case "pending":
      return "Being booked"
    case "failed":
      return "Not booked"
    case "not_booked":
      return "Not booked with Matkahuolto"
    case "not_supported":
      return "Claims and exchanges can't book a Matkahuolto return parcel yet"
  }
}
