import {
  ADDITIONAL_SERVICES,
  type AdditionalServiceCode,
  combineServices,
  savedServices,
  SERVICES_KEY,
} from "../../lib/additional-services"
import { isOutgoingProduct, methodProduct, servicesBlockingProduct, servicesForProduct } from "../../lib/shipments/products"

type Data = Record<string, unknown>

/** The setting saved for the ticked services: every service set to true or false. */
export function servicesSetting(codes: AdditionalServiceCode[]): Record<AdditionalServiceCode, boolean> {
  return Object.fromEntries(ADDITIONAL_SERVICES.map(({ code }) => [code, codes.includes(code)])) as Record<
    AdditionalServiceCode,
    boolean
  >
}

/**
 * A shipping option's `data` with the services set as ticked. The rest of `data` is kept, as the
 * provider needs its `id`. Medusa deep-merges `data` on update, so every service is set
 * explicitly: one left out would keep its old value.
 */
export function withServices(data: Data | null | undefined, codes: AdditionalServiceCode[]): Data {
  return { ...(data ?? {}), [SERVICES_KEY]: servicesSetting(codes) }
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

/**
 * The services saved on the order's Matkahuolto shipping methods, as they'd be booked, joined. Null if any of them
 * hasn't been worked out, as that one's parcel can't be booked yet.
 */
export function orderServices(order: { shipping_methods?: { data?: Data | null }[] | null }): AdditionalServiceCode[] | null {
  const methods = (order.shipping_methods ?? []).filter((m) => methodProduct(m.data) !== null)
  if (methods.length === 0) return null
  // As booked: a home delivery or business parcel drops extended storage.
  const saved = methods.map((m) => {
    const services = savedServices(m.data)
    return services && servicesForProduct(methodProduct(m.data)!, services)
  })
  return saved.every((list) => list !== null) ? combineServices(...(saved as AdditionalServiceCode[][])) : null
}

/**
 * The services that can be set on a shipping option: all of them for a pickup-point parcel,
 * without extended storage for home delivery and business parcels.
 */
export function servicesForOption(data: Data | null | undefined): AdditionalServiceCode[] {
  const codes = ADDITIONAL_SERVICES.map((service) => service.code)
  return isOutgoingProduct(data?.id) ? servicesForProduct(data.id, codes) : codes
}

/**
 * The services saved on the order's Matkahuolto shipping methods that stop a parcel being
 * booked: age checks on a parcel sent abroad.
 */
export function servicesBlockingBooking(order: { shipping_methods?: { data?: Data | null }[] | null }): AdditionalServiceCode[] {
  const blocking = (order.shipping_methods ?? []).flatMap((m) => {
    const product = methodProduct(m.data)
    const saved = savedServices(m.data)
    return product && saved ? servicesBlockingProduct(product, saved) : []
  })
  return combineServices(blocking)
}
