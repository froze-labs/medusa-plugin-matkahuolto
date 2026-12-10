export type PickupPointType = "terminal" | "parcel_point" | "parcel_locker" | "abroad" | "other"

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
  /** Distance from the searched address, when Matkahuolto reports it. */
  distance_km: number | null
}

/** Which kinds of pickup points a search returns. */
export type PickupPointFilter = "all" | "lockers" | "no_lockers" | "no_outdoor_lockers"

export type PickupPointSearch = {
  postalCode?: string
  streetAddress?: string
  city?: string
  /** Two-letter country code; Matkahuolto assumes FI when left out. */
  countryCode?: string
  filter?: PickupPointFilter
  limit?: number
}
