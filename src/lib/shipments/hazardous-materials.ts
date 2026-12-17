import { MedusaError } from "@medusajs/framework/utils"
import type { DangerousGoods, DangerousGoodsType, DangerousItem } from "./dangerous-goods"

// Kept apart from dangerous-goods.ts, which the admin bundle imports: this part is for booking.

/** At most this many hazardous-material entries go on one parcel. */
export const MAX_DANGEROUS_KINDS = 3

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
