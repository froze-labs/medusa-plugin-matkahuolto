import { XMLParser } from "fast-xml-parser"
import type { PickupPoint, PickupPointFilter, PickupPointSearch, PickupPointType } from "./types"

// Matkahuolto's office-type codes for the search filter.
const filterCodes: Record<PickupPointFilter, string> = {
  all: "",
  lockers: "A",
  no_lockers: "N",
  no_outdoor_lockers: "U",
}

// Office types in Matkahuolto's replies.
const typeCodes: Record<string, PickupPointType> = {
  MHA: "terminal",
  MHT: "terminal",
  MHM: "parcel_point",
  MHN: "parcel_point",
  MHE: "parcel_locker",
  MHX: "abroad",
}

/** Builds a pickup-point search request, or a lookup of one pickup point by id. */
export function buildSearchRequest(
  customerNumber: string,
  request: PickupPointSearch | { id: string }
): string {
  const fields: [string, string | undefined][] = [
    ["Login", customerNumber],
    ["Version", "1.0"],
  ]

  if ("id" in request) {
    fields.push(["Id", request.id])
  } else {
    fields.push(
      ["StreetAddress", request.streetAddress],
      ["PostalCode", request.postalCode],
      ["City", request.city],
      ["Country", request.countryCode],
      ["OfficeType", filterCodes[request.filter ?? "all"]],
      ["MaxResults", request.limit === undefined ? undefined : String(request.limit)]
    )
  }
  fields.push(["ResponseType", "XML"], ["Coordinates", "Y"])

  const body = fields
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `<${name}>${escapeXml(value!)}</${name}>`)
    .join("")

  // Matkahuolto's search reads requests as ISO-8859-1; the client encodes the body to match.
  return `<?xml version="1.0" encoding="ISO-8859-1"?><MHSearchOfficesRequest>${body}</MHSearchOfficesRequest>`
}

export type SearchResponse = { points: PickupPoint[] } | { errorCode: number }

const parser = new XMLParser({
  // Keep every value as text: ids and postal codes have leading zeros.
  parseTagValue: false,
  isArray: (name) => name === "Office",
  trimValues: true,
})

/** Parses a search reply. Throws if the text is not a pickup-point reply at all. */
export function parseSearchResponse(xml: string): SearchResponse {
  const reply = parser.parse(xml)?.MHSearchOfficesReply
  if (reply === undefined) {
    throw new Error("Not a pickup-point search reply")
  }
  if (reply === "" || reply === null) {
    return { points: [] }
  }
  if (reply.ErrorNbr !== undefined) {
    return { errorCode: Number(reply.ErrorNbr) }
  }

  const offices: Record<string, string>[] = reply.Office ?? []
  return { points: offices.map(toPickupPoint) }
}

function toPickupPoint(office: Record<string, string>): PickupPoint {
  const latitude = decimal(office.Latitude)
  const longitude = decimal(office.Longitude)

  return {
    id: text(office.Id),
    name: text(office.Name),
    type: typeCodes[text(office.Type)] ?? "other",
    address: {
      street: text(office.StreetAddress),
      postal_code: text(office.PostalCode),
      city: text(office.City),
      country_code: text(office.Country),
    },
    coordinates: latitude !== null && longitude !== null ? { latitude, longitude } : null,
    distance_km: decimal(office.Distance),
  }
}

function text(value: unknown): string {
  return value === undefined || value === null ? "" : String(value)
}

/** Matkahuolto writes decimals with a comma, e.g. "60,123456". */
function decimal(value: unknown): number | null {
  const raw = text(value).replace(",", ".")
  if (raw === "") {
    return null
  }
  const number = Number(raw)
  return Number.isFinite(number) ? number : null
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // The request is sent as ISO-8859-1, which cannot hold other characters: write them as
    // character references so they are neither corrupted nor read as markup.
    .replace(/[^\u0000-\u00ff]/gu, (char) => `&#x${char.codePointAt(0)!.toString(16)};`)
}
