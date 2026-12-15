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
}

/** What the merchant can do with a return parcel on the order page. */
export function returnActions(entry: ReturnParcelEntry): { canBookAgain: boolean; canCancel: boolean; canDownload: boolean } {
  if (entry.canceled) return { canBookAgain: false, canCancel: false, canDownload: false }
  return {
    canBookAgain: entry.status === "pending" || entry.status === "failed",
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
