import { DANGEROUS_GOODS_KEY, parseDangerousGoods, type DangerousGoods } from "../../lib/shipments/dangerous-goods"
import { savedDangerousGoods } from "../../lib/shipments/order-dangerous-goods"

/** The product page's dangerous-goods form, as text fields. */
export type DangerousGoodsForm = {
  type: "none" | "LQ" | "VA"
  unCode: string
  adrClass: string
  packingGroup: "" | "I" | "II" | "III"
  description: string
  technicalName: string
  additionalClass1: string
  additionalClass2: string
  weightPerUnitKg: string
}

export const EMPTY_DANGEROUS_GOODS_FORM: DangerousGoodsForm = {
  type: "none",
  unCode: "",
  adrClass: "",
  packingGroup: "",
  description: "",
  technicalName: "",
  additionalClass1: "",
  additionalClass2: "",
  weightPerUnitKg: "",
}

export const DANGEROUS_GOODS_TYPE_LABELS = {
  LQ: "Limited quantity (LQ)",
  VA: "Dangerous goods (VA)",
} as const

/** The form for a product's saved details; empty when it has none or they're unreadable. */
export function dangerousGoodsForm(setting: unknown): DangerousGoodsForm {
  const goods = parseDangerousGoods(setting)
  if (!goods || goods === "invalid") return EMPTY_DANGEROUS_GOODS_FORM
  const [class1 = "", class2 = ""] = goods.additionalClasses ?? []
  return {
    type: goods.type,
    unCode: goods.unCode,
    adrClass: goods.adrClass,
    packingGroup: goods.packingGroup ?? "",
    description: goods.description,
    technicalName: goods.technicalName ?? "",
    additionalClass1: class1,
    additionalClass2: class2,
    weightPerUnitKg: String(goods.weightPerUnitKg),
  }
}

/**
 * The form for a product's saved details, and whether those are incomplete (e.g. edited by hand):
 * then every booking of the product is refused, so the page must let them be fixed or cleared.
 */
export function dangerousGoodsFormState(setting: unknown): { form: DangerousGoodsForm; incomplete: boolean } {
  return { form: dangerousGoodsForm(setting), incomplete: parseDangerousGoods(setting) === "invalid" }
}

const weight = (text: string) => Number(text.trim().replace(",", "."))

/** What stops the form being saved; empty when it can be. */
export function dangerousGoodsFormProblems(form: DangerousGoodsForm): string[] {
  if (form.type === "none") return []
  const problems: string[] = []
  if (!/^\d{4}$/.test(form.unCode.trim())) problems.push("UN number must be 4 digits")
  if (!form.adrClass.trim()) problems.push("ADR class is required")
  if (!form.description.trim()) problems.push("Description is required")
  const kg = weight(form.weightPerUnitKg)
  if (!form.weightPerUnitKg.trim() || !Number.isFinite(kg) || kg <= 0) {
    problems.push("Hazardous weight per unit must be more than 0 kg")
  }
  return problems
}

/** The metadata saved for the form. Check {@link dangerousGoodsFormProblems} first. */
export function dangerousGoodsSetting(form: DangerousGoodsForm): DangerousGoods | { type: "none" } {
  if (form.type === "none") return { type: "none" }
  const additional = [form.additionalClass1, form.additionalClass2].map((c) => c.trim()).filter(Boolean)
  return {
    type: form.type,
    unCode: form.unCode.trim(),
    adrClass: form.adrClass.trim(),
    ...(form.packingGroup ? { packingGroup: form.packingGroup } : {}),
    description: form.description.trim(),
    ...(form.technicalName.trim() ? { technicalName: form.technicalName.trim() } : {}),
    ...(additional.length > 0 ? { additionalClasses: additional } : {}),
    weightPerUnitKg: weight(form.weightPerUnitKg),
  }
}

type OrderLike = {
  items?: { product_id?: string | null; product_title?: string | null }[] | null
  shipping_methods?: { data?: Record<string, unknown> | null }[] | null
}

/** The order's dangerous goods as saved on its Matkahuolto shipping methods, one line per product. */
export function orderDangerousGoodsLines(order: OrderLike): string[] {
  const titles = new Map((order.items ?? []).map((item) => [item.product_id, item.product_title]))
  const lines = new Map<string, string>()
  for (const method of order.shipping_methods ?? []) {
    const saved = savedDangerousGoods(method.data)
    for (const [productId, goods] of Object.entries(saved ?? {})) {
      if (lines.has(productId)) continue
      lines.set(
        productId,
        goods === "invalid"
          ? `Incomplete details on ${titles.get(productId) || productId}`
          : `${DANGEROUS_GOODS_TYPE_LABELS[goods.type]} – UN ${goods.unCode} ${goods.description}`
      )
    }
  }
  return [...lines.values()]
}

export { DANGEROUS_GOODS_KEY }
