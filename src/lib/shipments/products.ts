import type { AdditionalServiceCode } from "../additional-services"

/** The fulfillment options that send a parcel to the customer. */
export type OutgoingProduct = "pickup_point_parcel" | "home_parcel" | "business_parcel"

/** Each outgoing option's Matkahuolto product code and the name the admin shows. */
export const OUTGOING_PRODUCTS: Record<OutgoingProduct, { code: string; name: string }> = {
  pickup_point_parcel: { code: "80", name: "Matkahuolto pickup-point parcel" },
  home_parcel: { code: "34", name: "Matkahuolto home delivery" },
  business_parcel: { code: "30", name: "Matkahuolto business parcel" },
}

export function isOutgoingProduct(value: unknown): value is OutgoingProduct {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(OUTGOING_PRODUCTS, value)
}

/** The services sent with a product: extended storage only with pickup-point parcels. */
export function servicesForProduct(product: OutgoingProduct, services: AdditionalServiceCode[]): AdditionalServiceCode[] {
  return product === "pickup_point_parcel" ? services : services.filter((code) => code !== "SP1")
}

/** The shipping-method key that says which parcel to book. */
export const PRODUCT_KEY = "matkahuolto_product"

/**
 * The parcel a shipping method books: the product saved on it, or a pickup-point parcel for a
 * method with only a pickup point (saved before home delivery existed). Null if neither.
 */
export function methodProduct(data: Record<string, unknown> | null | undefined): OutgoingProduct | null {
  const saved = data?.[PRODUCT_KEY]
  if (isOutgoingProduct(saved)) return saved
  if (saved === undefined && typeof data?.pickup_point_id === "string" && data.pickup_point_id) return "pickup_point_parcel"
  return null
}
