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
