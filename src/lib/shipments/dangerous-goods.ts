import { MedusaError } from "@medusajs/framework/utils"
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

/** At most this many hazardous-material entries go on one parcel. */
export const MAX_DANGEROUS_KINDS = 3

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

/** One hazardous-material entry of a parcel, as Matkahuolto takes it. */
export type HazardousMaterial = {
  unCode: string
  adrClass: string
  adrPackageGroup?: string
  adrDescription: string
  adrTechnicalName?: string
  adrWeight: number
  adrType: DangerousGoodsType
  adrAdditionalClass1?: string
  adrAdditionalClass2?: string
}

/** A fulfilled line of a dangerous product. */
export type DangerousItem = { productId: string; title: string; quantity: number; goods: DangerousGoods }

const round3 = (value: number) => Math.round(value * 1000) / 1000

/**
 * The parcel's hazardous-material entries: one per product, weighing the product's hazardous
 * weight per unit times the quantity fulfilled. Optional details are left out, as Matkahuolto
 * refuses them empty. Refuses more than {@link MAX_DANGEROUS_KINDS} products.
 */
export function hazardousEntries(items: DangerousItem[]): HazardousMaterial[] {
  const byProduct = new Map<string, { goods: DangerousGoods; quantity: number }>()
  for (const item of items) {
    const entry = byProduct.get(item.productId)
    if (entry) entry.quantity += item.quantity
    else byProduct.set(item.productId, { goods: item.goods, quantity: item.quantity })
  }
  if (byProduct.size > MAX_DANGEROUS_KINDS) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `This parcel has more than ${MAX_DANGEROUS_KINDS} kinds of dangerous goods; Matkahuolto accepts at most ` +
        `${MAX_DANGEROUS_KINDS} per parcel. Fulfil them in separate shipments.`
    )
  }
  return [...byProduct.values()].map(({ goods, quantity }) => {
    const [class1, class2] = goods.additionalClasses ?? []
    return {
      unCode: goods.unCode,
      adrClass: goods.adrClass,
      ...(goods.packingGroup ? { adrPackageGroup: goods.packingGroup } : {}),
      adrDescription: goods.description,
      ...(goods.technicalName ? { adrTechnicalName: goods.technicalName } : {}),
      adrWeight: round3(goods.weightPerUnitKg * quantity),
      adrType: goods.type,
      ...(class1 ? { adrAdditionalClass1: class1 } : {}),
      ...(class2 ? { adrAdditionalClass2: class2 } : {}),
    }
  })
}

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
