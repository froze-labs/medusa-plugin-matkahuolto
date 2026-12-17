import { MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import type { BookingOptions } from "../options"
import { DANGEROUS_GOODS_KEY, parseDangerousGoods } from "./dangerous-goods"
import { findMatkahuoltoMethods, type GraphQuery, type ShippingMethod } from "./matkahuolto-methods"
import type { ParcelInput } from "./parcels"
import { parcelsSchema } from "./parcels-schema"
import { isOutgoingProduct, methodProduct, OUTGOING_PRODUCTS, PRODUCT_KEY } from "./products"
import { toNumber } from "./request"

type OrderItem = {
  id: string
  title?: string | null
  product_title?: string | null
  quantity?: unknown
  requires_shipping?: boolean | null
  detail?: { fulfilled_quantity?: unknown } | null
  variant?: {
    weight?: number | null
    product?: {
      id?: string | null
      metadata?: Record<string, unknown> | null
      shipping_profile?: { id?: string | null } | null
    } | null
  } | null
}

type Option = {
  id: string
  shipping_profile_id?: string | null
  data?: Record<string, unknown> | null
  service_zone?: { fulfillment_set?: { location?: { id: string; name?: string | null } | null } | null } | null
}

/** An item the packer can put in the parcels. */
export type MultiParcelItem = { id: string; title: string; quantity: number; weight_kg: number | null; dangerous: boolean }

export type MultiParcelPreparation = {
  multi_parcel: { available: boolean; reason?: string }
  product_name: string
  locations: { id: string; name: string }[]
  items: MultiParcelItem[]
}

type Deps = { query: GraphQuery; weightUnit: BookingOptions["weightUnit"] }

/**
 * What the "Ship in several parcels" drawer needs: the order's items waiting to be fulfilled with
 * its Matkahuolto shipment (with each unit's weight in kilograms and whether it is dangerous
 * goods, from the products' current details), the stock location the shipping option ships
 * from, and whether the shipment can be sent in several parcels at all.
 */
export async function prepareMultiParcel(orderId: string, deps: Deps): Promise<MultiParcelPreparation> {
  return (await prepare(orderId, deps)).preparation
}

async function prepare(orderId: string, deps: Deps): Promise<{ preparation: MultiParcelPreparation; shippingOptionId: string }> {
  const { data: orders } = await deps.query.graph({
    entity: "order",
    fields: [
      "id",
      "items.id",
      "items.title",
      "items.product_title",
      "items.quantity",
      "items.requires_shipping",
      "items.detail.fulfilled_quantity",
      "items.variant.weight",
      "items.variant.product.id",
      "items.variant.product.metadata",
      "items.variant.product.shipping_profile.id",
      "shipping_methods.id",
      "shipping_methods.shipping_option_id",
      "shipping_methods.data",
    ],
    filters: { id: orderId },
  })
  const order = orders[0] as { items?: OrderItem[] | null; shipping_methods?: ShippingMethod[] | null } | undefined
  const { methods } = order ? await findMatkahuoltoMethods(order.shipping_methods, deps.query) : { methods: [] }
  const method = methods[0]
  if (!method) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Order ${orderId} has no Matkahuolto shipping method`)
  }

  const { data: options } = await deps.query.graph({
    entity: "shipping_option",
    fields: ["id", "shipping_profile_id", "data", "service_zone.fulfillment_set.location.id", "service_zone.fulfillment_set.location.name"],
    filters: { id: method.shipping_option_id },
  })
  const option = options[0] as Option | undefined
  const optionProduct = option?.data?.id
  const product =
    methodProduct(method.data) ??
    (method.data?.[PRODUCT_KEY] === undefined && isOutgoingProduct(optionProduct) ? optionProduct : null)
  const info = product ? OUTGOING_PRODUCTS[product] : null

  const items: MultiParcelItem[] = []
  for (const item of order?.items ?? []) {
    if (item.requires_shipping === false) continue
    const profile = item.variant?.product?.shipping_profile?.id
    if (option?.shipping_profile_id && profile && profile !== option.shipping_profile_id) continue
    const quantity = toNumber(item.quantity) - (toNumber(item.detail?.fulfilled_quantity) || 0)
    if (!(quantity > 0)) continue
    const weight = item.variant?.weight
    items.push({
      id: item.id,
      title: item.product_title || item.title || item.id,
      quantity,
      weight_kg:
        typeof weight === "number" && weight > 0
          ? Math.round((deps.weightUnit === "g" ? weight / 1000 : weight) * 1000) / 1000
          : null,
      dangerous: parseDangerousGoods(item.variant?.product?.metadata?.[DANGEROUS_GOODS_KEY]) !== null,
    })
  }

  const location = option?.service_zone?.fulfillment_set?.location
  let reason: string | undefined
  if (!info) reason = "This order's Matkahuolto shipping method doesn't say which parcel to book"
  else if (info.singleParcel) reason = `${info.name} is always one parcel, so it can't be sent in several parcels`
  else if (items.length === 0) reason = "Nothing in this order is waiting to be fulfilled"

  return {
    preparation: {
      multi_parcel: reason ? { available: false, reason } : { available: true },
      product_name: info?.name ?? "",
      locations: location ? [{ id: location.id, name: location.name || location.id }] : [],
      items,
    },
    shippingOptionId: method.shipping_option_id!,
  }
}

const requestSchema = z.object({
  location_id: z.string().trim().min(1),
  items: z.array(z.object({ id: z.string().min(1), quantity: z.number().int().positive() })).min(1),
  parcels: parcelsSchema,
})

export type MultiParcelRequest = {
  /** The order's Matkahuolto shipping option, which the fulfillment must use. */
  shipping_option_id: string
  location_id: string
  items: { id: string; quantity: number }[]
  parcels: ParcelInput[]
}

/**
 * Checks a "Ship in several parcels" request before the fulfillment is created: the shape, that
 * the shipment can go in several parcels, that each item is waiting to be fulfilled in that
 * quantity, and that none is dangerous goods (every parcel would need hazard details).
 */
export async function checkMultiParcelRequest(orderId: string, body: unknown, deps: Deps): Promise<MultiParcelRequest> {
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid request: ${problems.join("; ")}`)
  }
  const { preparation, shippingOptionId } = await prepare(orderId, deps)
  const { reason } = preparation.multi_parcel
  if (reason && reason !== "Nothing in this order is waiting to be fulfilled") {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, reason)
  }
  if (!preparation.locations.some((location) => location.id === parsed.data.location_id)) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `${preparation.product_name} doesn't ship from that stock location`
    )
  }
  const waiting = new Map(preparation.items.map((item) => [item.id, item]))
  for (const { id, quantity } of parsed.data.items) {
    const item = waiting.get(id)
    if (!item) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Item ${id} isn't waiting to be fulfilled with this Matkahuolto shipment`)
    }
    if (quantity > item.quantity) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Only ${item.quantity} of ${item.title} are waiting to be fulfilled`)
    }
    if (item.dangerous) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Dangerous goods can only be sent in a one-parcel shipment. Fulfil ${item.title} on its own with Medusa's Create fulfillment.`
      )
    }
  }
  return { ...parsed.data, shipping_option_id: shippingOptionId }
}
