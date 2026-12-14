// Matkahuolto additional services the plugin offers for pickup-point parcels. Kept free of Medusa
// framework imports: the admin bundle uses this file too.

export type AdditionalServiceCode = "EK" | "SP1" | "IR18" | "IR20"

/** The offered services, in the order they are shown and sent. */
export const ADDITIONAL_SERVICES: readonly { code: AdditionalServiceCode; label: string }[] = [
  { code: "EK", label: "Handle with care" },
  { code: "SP1", label: "Extended storage (7 days)" },
  { code: "IR18", label: "Age verification (18+)" },
  { code: "IR20", label: "Age verification (20+)" },
]

/**
 * Where the services are kept: a `{ [code]: boolean }` map on a shipping option's data and a
 * product's metadata, and the worked-out list on an order's shipping method data.
 */
export const SERVICES_KEY = "matkahuolto_services"

const CODES = ADDITIONAL_SERVICES.map((service) => service.code)

function isCode(value: unknown): value is AdditionalServiceCode {
  return typeof value === "string" && (CODES as string[]).includes(value)
}

function inCatalogueOrder(codes: Iterable<AdditionalServiceCode>): AdditionalServiceCode[] {
  const wanted = new Set(codes)
  return CODES.filter((code) => wanted.has(code))
}

/** The services ticked in a `{ [code]: boolean }` setting. Anything else is ignored. */
export function selectedServices(setting: unknown): AdditionalServiceCode[] {
  if (typeof setting !== "object" || setting === null || Array.isArray(setting)) return []
  const map = setting as Record<string, unknown>
  return CODES.filter((code) => map[code] === true)
}

/** All services the lists name, once each. When both age checks are named, only 20+ is kept. */
export function combineServices(...lists: AdditionalServiceCode[][]): AdditionalServiceCode[] {
  const codes = inCatalogueOrder(lists.flat())
  return codes.includes("IR20") ? codes.filter((code) => code !== "IR18") : codes
}

/** The services saved on a shipping method's data, or null when they haven't been worked out. */
export function savedServices(data: unknown): AdditionalServiceCode[] | null {
  if (typeof data !== "object" || data === null) return null
  const saved = (data as Record<string, unknown>)[SERVICES_KEY]
  if (!Array.isArray(saved)) return null
  return inCatalogueOrder(saved.filter(isCode))
}

export function serviceLabel(code: string): string {
  return ADDITIONAL_SERVICES.find((service) => service.code === code)?.label ?? code
}
