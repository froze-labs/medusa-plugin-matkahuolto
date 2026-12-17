import { DANGEROUS_GOODS_KEY, parseDangerousGoods, type DangerousGoods } from "./dangerous-goods"
import { findMatkahuoltoMethods, type GraphQuery, type OrderShippingMethods } from "./matkahuolto-methods"

/** The shipping-method key that says when the details were last refreshed for booking. */
export const DANGEROUS_GOODS_CHECKED_KEY = "matkahuolto_dangerous_goods_checked_at"

/** How long a refresh counts for booking: it runs right before a fulfillment is created. */
export const DANGEROUS_GOODS_CHECK_VALID_MS = 15 * 60 * 1000

/** The dangerous-goods details of an order's products, by product id, as saved on its shipping method. */
export type SavedDangerousGoods = Record<string, DangerousGoods | "invalid">

type OrderItem = {
  product_id?: string | null
  variant?: { product?: { id?: string | null; metadata?: Record<string, unknown> | null } | null } | null
} | null

/** The dangerous products among the order's items, from their current product metadata. */
export function dangerousGoodsOfItems(items: OrderItem[] | null | undefined): SavedDangerousGoods {
  const map: SavedDangerousGoods = {}
  for (const item of items ?? []) {
    const product = item?.variant?.product
    if (!product?.id) continue
    const goods = parseDangerousGoods(product.metadata?.[DANGEROUS_GOODS_KEY])
    if (goods) map[product.id] = goods
  }
  return map
}

/**
 * The dangerous-goods map saved on a shipping method, each entry checked again; null when the
 * method has none, i.e. it wasn't refreshed before booking.
 */
export function savedDangerousGoods(data: unknown): SavedDangerousGoods | null {
  const saved = (data as Record<string, unknown> | null | undefined)?.[DANGEROUS_GOODS_KEY]
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return null
  const map: SavedDangerousGoods = {}
  for (const [productId, entry] of Object.entries(saved)) {
    const goods = entry === "invalid" ? "invalid" : parseDangerousGoods(entry)
    if (goods) map[productId] = goods
  }
  return map
}

/**
 * The map booking may use: only one refreshed in the last {@link DANGEROUS_GOODS_CHECK_VALID_MS},
 * so a product marked dangerous after the order was placed can't be booked from the copy saved
 * then. Null otherwise.
 */
export function checkedDangerousGoods(data: unknown, now: number = Date.now()): SavedDangerousGoods | null {
  const checkedAt = Date.parse(String((data as Record<string, unknown> | null | undefined)?.[DANGEROUS_GOODS_CHECKED_KEY] ?? ""))
  if (!Number.isFinite(checkedAt) || now - checkedAt > DANGEROUS_GOODS_CHECK_VALID_MS || checkedAt - now > 60_000) {
    return null
  }
  return savedDangerousGoods(data)
}

/**
 * Copies the order's products' current dangerous-goods details onto each of its Matkahuolto
 * shipping methods, where booking reads them: the provider can't read product metadata. Run right
 * before creating a fulfillment; the plugin does so for fulfillments created in the admin. Custom
 * code that creates fulfillments itself must call this first: booking is refused unless it ran in
 * the last 15 minutes.
 *
 * Returns the map, or null when the order has no Matkahuolto shipping method.
 */
export async function refreshOrderDangerousGoods(
  orderId: string,
  deps: { query: GraphQuery; orders: OrderShippingMethods }
): Promise<SavedDangerousGoods | null> {
  const { data: orders } = await deps.query.graph({
    entity: "order",
    fields: ["id", "items.product_id", "items.variant.product.id", "items.variant.product.metadata", "shipping_methods.id", "shipping_methods.shipping_option_id", "shipping_methods.data"],
    filters: { id: orderId },
  })
  const order = orders[0] as { items?: OrderItem[] | null; shipping_methods?: Parameters<typeof findMatkahuoltoMethods>[0] } | undefined
  if (!order) return null
  const { methods } = await findMatkahuoltoMethods(order.shipping_methods, deps.query)
  if (methods.length === 0) return null

  const map = dangerousGoodsOfItems(order.items)
  // A product deleted since the order can't be read any more: keep what was saved for it, so its
  // line is still booked with its hazard details.
  for (const item of order.items ?? []) {
    const productId = item?.product_id
    if (!productId || item?.variant?.product?.id || map[productId]) continue
    const before = methods.map((method) => savedDangerousGoods(method.data)?.[productId]).find(Boolean)
    if (before) map[productId] = before
  }
  await deps.orders.updateOrderShippingMethods(
    methods.map((method) => ({
      id: method.id,
      data: { ...(method.data ?? {}), [DANGEROUS_GOODS_KEY]: map, [DANGEROUS_GOODS_CHECKED_KEY]: new Date().toISOString() },
    }))
  )
  return map
}
