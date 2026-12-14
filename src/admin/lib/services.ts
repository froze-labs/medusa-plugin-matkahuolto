import {
  ADDITIONAL_SERVICES,
  type AdditionalServiceCode,
  savedServices,
  SERVICES_KEY,
} from "../../lib/additional-services"

type Data = Record<string, unknown>

/**
 * `data` (or `metadata`) with the services set as ticked. Every service gets an explicit true or
 * false, because Medusa merges saved JSON: a service left out would keep its old value.
 */
export function withServices(data: Data | null | undefined, codes: AdditionalServiceCode[]): Data {
  return {
    ...(data ?? {}),
    [SERVICES_KEY]: Object.fromEntries(ADDITIONAL_SERVICES.map(({ code }) => [code, codes.includes(code)])),
  }
}

type LocationLike = {
  fulfillment_sets?:
    | {
        service_zones?:
          | { shipping_options?: { id: string; name: string; provider_id?: string | null; data?: Data | null }[] | null }[]
          | null
      }[]
    | null
}

export type LocationOption = { id: string; name: string; data: Data }

/** The stock location's shipping options that use this plugin's provider. */
export function matkahuoltoOptionsOfLocation(location: LocationLike): LocationOption[] {
  return (location.fulfillment_sets ?? [])
    .flatMap((set) => set.service_zones ?? [])
    .flatMap((zone) => zone.shipping_options ?? [])
    .filter((option) => (option.provider_id ?? "").startsWith("matkahuolto_"))
    .map((option) => ({ id: option.id, name: option.name, data: option.data ?? {} }))
}

/** The services saved on the order's Matkahuolto shipping method, or null if not worked out. */
export function orderServices(order: { shipping_methods?: { data?: Data | null }[] | null }): AdditionalServiceCode[] | null {
  const method = (order.shipping_methods ?? []).find((m) => typeof m.data?.pickup_point_id === "string")
  return method ? savedServices(method.data) : null
}
