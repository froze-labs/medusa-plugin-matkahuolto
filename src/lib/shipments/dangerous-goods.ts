import { OUTGOING_PRODUCTS, type OutgoingProduct } from "./products"

/** Limited quantity (LQ) or dangerous goods (VA), as Matkahuolto's services name them. */
export type DangerousGoodsType = "LQ" | "VA"

/** A product's dangerous-goods details, as the shop owner enters them on the product page. */
export type DangerousGoods = {
  type: DangerousGoodsType
  unCode: string
  adrClass: string
  packingGroup?: "I" | "II" | "III"
  description: string
  technicalName?: string
  additionalClasses?: string[]
  weightPerUnitKg: number
}

/** The product metadata key that holds the details, and the shipping-method key they're copied to. */
export const DANGEROUS_GOODS_KEY = "matkahuolto_dangerous_goods"

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "")

/**
 * A product's dangerous-goods details: null when it isn't dangerous goods, "invalid" when it is
 * but a required detail is missing or malformed (e.g. edited by hand in the metadata editor), so
 * booking can refuse rather than send the parcel without its details.
 */
export function parseDangerousGoods(setting: unknown): DangerousGoods | null | "invalid" {
  if (setting === undefined || setting === null) return null
  if (typeof setting !== "object" || Array.isArray(setting)) return "invalid"
  const value = setting as Record<string, unknown>
  if (value.type === "none") return null
  if (value.type !== "LQ" && value.type !== "VA") return "invalid"

  const unCode = text(value.unCode)
  const adrClass = text(value.adrClass)
  const description = text(value.description)
  const weight = value.weightPerUnitKg
  const packingGroup = value.packingGroup
  if (!/^\d{4}$/.test(unCode) || !adrClass || !description) return "invalid"
  if (typeof weight !== "number" || !Number.isFinite(weight) || weight <= 0) return "invalid"
  if (packingGroup !== undefined && packingGroup !== null && packingGroup !== "I" && packingGroup !== "II" && packingGroup !== "III") {
    return "invalid"
  }
  const additional = Array.isArray(value.additionalClasses) ? value.additionalClasses.map(text).filter(Boolean) : []
  if (value.additionalClasses !== undefined && !Array.isArray(value.additionalClasses)) return "invalid"
  if (additional.length > 2) return "invalid"
  const technicalName = text(value.technicalName)

  return {
    type: value.type,
    unCode,
    adrClass,
    ...(packingGroup ? { packingGroup } : {}),
    description,
    ...(technicalName ? { technicalName } : {}),
    ...(additional.length > 0 ? { additionalClasses: additional } : {}),
    weightPerUnitKg: weight,
  }
}

/** A fulfilled line of a dangerous product. */
export type DangerousItem = { productId: string; title: string; quantity: number; goods: DangerousGoods }

/**
 * Why dangerous items can't be booked as this product, or null. Both LQ and VA were accepted on
 * every parcel in Finland; parcels sent abroad don't take them.
 */
export function dangerousGoodsProblem(product: OutgoingProduct, items: DangerousItem[]): string | null {
  if (items.length === 0) return null
  const info = OUTGOING_PRODUCTS[product]
  if (info.international) {
    return `Dangerous goods can't be sent abroad with this plugin, so this order can't be booked as ${info.name}.`
  }
  return null
}
