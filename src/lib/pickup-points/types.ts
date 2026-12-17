export type PickupPointType = "parcel_point" | "parcel_locker" | "other"

/** One day's opening hours, as Matkahuolto gives them. Days not listed are closed. */
export type OpeningHours = {
  /** English day name in lowercase, e.g. "monday". */
  day: string
  /** Local time, "HH:MM". */
  opens: string
  closes: string
}

export type PickupPoint = {
  /** Matkahuolto's id for the pickup point; sent with the shipment. */
  id: string
  name: string
  type: PickupPointType
  address: {
    street: string
    postal_code: string
    city: string
    country_code: string
  }
  coordinates: { latitude: number; longitude: number } | null
  /** Distance in kilometres from the searched address, when Matkahuolto reports it. */
  distance_km: number | null
  /** Opening hours, or null when Matkahuolto gives none. */
  opening_hours: OpeningHours[] | null
}

/** Which kinds of pickup points a search returns. */
export type PickupPointFilter = "all" | "lockers" | "no_lockers" | "no_outdoor_lockers"

export type PickupPointSearch = {
  postalCode?: string
  streetAddress?: string
  city?: string
  /** Two-letter country code in capitals; Matkahuolto assumes FI when left out. */
  countryCode?: string
  filter?: PickupPointFilter
  /** Only points that accept dangerous goods (VA). */
  dangerousGoods?: boolean
  /** Only points that accept limited quantities (LQ). */
  limitedQuantity?: boolean
  limit?: number
}
