import type { OpeningHours, PickupPoint, PickupPointType } from "./types"

// Office types in Matkahuolto's replies (types.requestedType).
const typeCodes: Record<string, PickupPointType> = {
  "parcel-point": "parcel_point",
  "parcel-locker": "parcel_locker",
}

/**
 * Reads pickup points from a Matkahuolto reply: a list, or a single pickup point (as the lookup
 * by id returns). Entries without an id are skipped.
 */
export function parsePickupPoints(reply: unknown): PickupPoint[] {
  const entries = Array.isArray(reply) ? reply : [reply]
  return entries.map(parsePickupPoint).filter((point): point is PickupPoint => point !== null)
}

/**
 * Matkahuolto's replies differ from its published schema (ids are strings, coordinates are
 * latitudeN/longitudeE, opening hours are not described), so every field is read defensively.
 */
function parsePickupPoint(raw: unknown): PickupPoint | null {
  if (!isRecord(raw)) return null
  const id = text(raw.id)
  if (id === "") return null

  const address = isRecord(raw.address) ? raw.address : {}
  const coordinates = isRecord(raw.coordinates) ? raw.coordinates : {}
  const latitude = number(coordinates.latitudeN ?? coordinates.latitude)
  const longitude = number(coordinates.longitudeE ?? coordinates.longitude)
  const types = isRecord(raw.types) ? raw.types : {}

  return {
    id,
    name: text(raw.name),
    type: typeCodes[text(types.requestedType)] ?? "other",
    address: {
      street: text(address.streetName),
      postal_code: text(address.postalCode),
      city: text(address.city),
      country_code: text(address.country).toUpperCase(),
    },
    coordinates: latitude !== null && longitude !== null ? { latitude, longitude } : null,
    distance_km: number(raw.distance),
    opening_hours: openingHours(raw.openingHours),
  }
}

function openingHours(value: unknown): OpeningHours[] | null {
  if (!Array.isArray(value)) return null
  return value.filter(isRecord).flatMap((entry) => {
    const day = text(entry.day).toLowerCase()
    const opens = text(entry.opening)
    const closes = text(entry.closing)
    return day && opens && closes ? [{ day, opens, closes }] : []
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : ""
}

function number(value: unknown): number | null {
  const parsed = typeof value === "string" && value.trim() !== "" ? Number(value) : value
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : null
}
