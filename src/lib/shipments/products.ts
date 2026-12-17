import type { AdditionalServiceCode } from "../additional-services"

/** The fulfillment options that send a parcel to the customer. */
export type OutgoingProduct =
  | "pickup_point_parcel"
  | "home_parcel"
  | "business_parcel"
  | "xxs_parcel"
  | "xxs_letterbox"
  | "international_pickup_point_parcel"
  | "international_business_parcel"
  | "international_home_parcel"

export type OutgoingProductInfo = {
  /** Matkahuolto's product code. */
  code: string
  /** The name the admin shows. */
  name: string
  /** Goes to a pickup point the customer chose; otherwise to the shipping address. */
  pickupPoint: boolean
  /** Goes to an address outside Finland; otherwise to one in Finland. */
  international: boolean
  /** Addressed to the receiver's company when the address has one. */
  toCompany: boolean
  /** Matkahuolto's weight limit for the product, when the plugin checks one. */
  maxWeightKg?: number
  /** Always one parcel per shipment. */
  singleParcel?: true
}

/** Each outgoing option's Matkahuolto product and how it is booked. */
export const OUTGOING_PRODUCTS: Record<OutgoingProduct, OutgoingProductInfo> = {
  pickup_point_parcel: { code: "80", name: "Matkahuolto pickup-point parcel", pickupPoint: true, international: false, toCompany: false },
  home_parcel: { code: "34", name: "Matkahuolto home delivery", pickupPoint: false, international: false, toCompany: false },
  business_parcel: { code: "30", name: "Matkahuolto business parcel", pickupPoint: false, international: false, toCompany: true },
  xxs_parcel: { code: "84", name: "Matkahuolto XXS parcel", pickupPoint: true, international: false, toCompany: false, maxWeightKg: 30, singleParcel: true },
  xxs_letterbox: { code: "37", name: "Matkahuolto XXS letterbox parcel", pickupPoint: false, international: false, toCompany: false, maxWeightKg: 1, singleParcel: true },
  international_pickup_point_parcel: {
    code: "95",
    name: "Matkahuolto international pickup-point parcel",
    pickupPoint: true,
    international: true,
    toCompany: false,
  },
  international_business_parcel: {
    code: "96",
    name: "Matkahuolto international business parcel",
    pickupPoint: false,
    international: true,
    toCompany: true,
  },
  international_home_parcel: {
    code: "97",
    name: "Matkahuolto international home delivery",
    pickupPoint: false,
    international: true,
    toCompany: false,
  },
}

export function isOutgoingProduct(value: unknown): value is OutgoingProduct {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(OUTGOING_PRODUCTS, value)
}

/**
 * The services sent with a product: all of them with pickup-point parcels, all but extended
 * storage with other parcels in Finland, and none with parcels sent abroad.
 */
export function servicesForProduct(product: OutgoingProduct, services: AdditionalServiceCode[]): AdditionalServiceCode[] {
  if (OUTGOING_PRODUCTS[product].international) return []
  return product === "pickup_point_parcel" ? services : services.filter((code) => code !== "SP1")
}

/** Services that stop a product being booked: age checks, which aren't available abroad. */
export function servicesBlockingProduct(product: OutgoingProduct, services: AdditionalServiceCode[]): AdditionalServiceCode[] {
  return OUTGOING_PRODUCTS[product].international ? services.filter((code) => code === "IR18" || code === "IR20") : []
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
