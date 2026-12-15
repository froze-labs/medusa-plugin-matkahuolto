import { MedusaError } from "@medusajs/framework/utils"
import { customerReturnsAllowed, type MatkahuoltoOptions } from "../options"
import { shipmentWeightKg } from "../shipments/request"
import { returnSender } from "./book-return"
import { RETURN_PARCEL_OPTION } from "./return-option"

type Query = {
  graph(input: { entity: string; fields: string[]; filters: Record<string, unknown> }): Promise<{ data: unknown[] }>
}

type Body = {
  order_id?: unknown
  items?: unknown
  return_shipping?: { option_id?: unknown } | null
}

/**
 * Checks a storefront return before Medusa creates it. A return that uses a Matkahuolto return
 * parcel option is refused unless the plugin lets customers start returns, and, when the plugin
 * books parcels, unless the parcel can be booked: the customer then hears now, not after the
 * return exists. Other returns, and bodies Medusa will reject anyway, pass through.
 */
export async function checkStoreReturn(body: unknown, deps: { query: Query; options: MatkahuoltoOptions }): Promise<void> {
  const input = (body ?? {}) as Body
  const optionId = input.return_shipping?.option_id
  if (typeof optionId !== "string" || typeof input.order_id !== "string") return

  const { data: options } = await deps.query.graph({
    entity: "shipping_option",
    fields: ["id", "provider_id", "data"],
    filters: { id: optionId },
  })
  const option = options[0] as { provider_id?: string | null; data?: Record<string, unknown> | null } | undefined
  if (!/^matkahuolto_/.test(option?.provider_id ?? "") || option?.data?.id !== RETURN_PARCEL_OPTION) return

  if (!customerReturnsAllowed(deps.options)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This shop doesn't accept returns through Matkahuolto in the storefront. Please contact the shop."
    )
  }
  const booking = deps.options.booking
  if (!booking) return

  const { data: orders } = await deps.query.graph({
    entity: "order",
    fields: ["id", "email", "shipping_address.*", "items.id", "items.title", "items.product_title", "items.variant.weight"],
    filters: { id: input.order_id },
  })
  const order = orders[0] as Parameters<typeof returnSender>[0] & Parameters<typeof shipmentWeightKg>[1]
  if (!order) return // Medusa answers for an unknown order.

  returnSender(order)
  const items = Array.isArray(input.items) ? (input.items as { id?: unknown; quantity?: unknown }[]) : []
  shipmentWeightKg(
    items.map((item) => ({ line_item_id: typeof item.id === "string" ? item.id : "", quantity: item.quantity })),
    order,
    booking.weightUnit
  )
}
