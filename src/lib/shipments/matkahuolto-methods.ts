export type GraphQuery = {
  graph(input: {
    entity: string
    fields: string[]
    filters: Record<string, unknown>
  }): Promise<{ data: unknown[] }>
}

export type OrderShippingMethods = {
  updateOrderShippingMethods(data: { id: string; data: Record<string, unknown> }[]): Promise<unknown>
}

export type ShippingMethod = { id: string; shipping_option_id?: string | null; data?: Record<string, unknown> | null }

export type ShippingOption = { id: string; provider_id?: string | null; data?: Record<string, unknown> | null }

/** Fulfillment providers registered from this plugin get ids like `matkahuolto_<id>`. */
const isMatkahuolto = (option: ShippingOption) => (option.provider_id ?? "").startsWith("matkahuolto_")

/** The order's shipping methods whose shipping option is one of this plugin's, with those options. */
export async function findMatkahuoltoMethods(
  shippingMethods: ShippingMethod[] | null | undefined,
  query: GraphQuery
): Promise<{ methods: ShippingMethod[]; options: Map<string, ShippingOption> }> {
  const withOption = (shippingMethods ?? []).filter((method) => method.shipping_option_id)
  if (withOption.length === 0) return { methods: [], options: new Map() }
  const { data } = await query.graph({
    entity: "shipping_option",
    fields: ["id", "provider_id", "data"],
    filters: { id: withOption.map((method) => method.shipping_option_id) },
  })
  const options = new Map((data as ShippingOption[]).filter(isMatkahuolto).map((option) => [option.id, option]))
  return { methods: withOption.filter((method) => options.has(method.shipping_option_id!)), options }
}
