import {
  type AdditionalServiceCode,
  combineServices,
  savedServices,
  selectedServices,
  SERVICES_KEY,
} from "../additional-services"

type GraphQuery = {
  graph(input: {
    entity: string
    fields: string[]
    filters: Record<string, unknown>
  }): Promise<{ data: unknown[] }>
}

type OrderShippingMethods = {
  updateOrderShippingMethods(data: { id: string; data: Record<string, unknown> }[]): Promise<unknown>
}

type Order = {
  items?: ({ variant?: { product?: { metadata?: Record<string, unknown> | null } | null } | null } | null)[] | null
  shipping_methods?: { id: string; shipping_option_id?: string | null; data?: Record<string, unknown> | null }[] | null
}

type ShippingOption = { id: string; provider_id?: string | null; data?: Record<string, unknown> | null }

/** Fulfillment providers registered from this plugin get ids like `matkahuolto_<id>`. */
const isMatkahuolto = (option: ShippingOption) => (option.provider_id ?? "").startsWith("matkahuolto_")

/**
 * Works out the order's Matkahuolto additional services, from its Matkahuolto shipping option and
 * its products, and saves them on that shipping method's data. Services already saved are kept:
 * they are what the order was placed with. Null when the order has no Matkahuolto shipping method.
 */
export async function saveOrderServices(
  orderId: string,
  deps: { query: GraphQuery; orders: OrderShippingMethods }
): Promise<AdditionalServiceCode[] | null> {
  const { data: orders } = await deps.query.graph({
    entity: "order",
    fields: [
      "id",
      "items.variant.product.metadata",
      "shipping_methods.id",
      "shipping_methods.shipping_option_id",
      "shipping_methods.data",
    ],
    filters: { id: orderId },
  })
  const order = orders[0] as Order | undefined
  const methods = (order?.shipping_methods ?? []).filter((method) => method.shipping_option_id)
  if (!order || methods.length === 0) return null

  const { data: options } = await deps.query.graph({
    entity: "shipping_option",
    fields: ["id", "provider_id", "data"],
    filters: { id: methods.map((method) => method.shipping_option_id) },
  })
  const matkahuoltoOptions = new Map(
    (options as ShippingOption[]).filter(isMatkahuolto).map((option) => [option.id, option])
  )
  const method = methods.find((m) => matkahuoltoOptions.has(m.shipping_option_id!))
  if (!method) return null

  const saved = savedServices(method.data)
  if (saved) return saved

  const productServices = (order.items ?? []).map((item) =>
    selectedServices(item?.variant?.product?.metadata?.[SERVICES_KEY])
  )
  const optionServices = selectedServices(matkahuoltoOptions.get(method.shipping_option_id!)?.data?.[SERVICES_KEY])
  const services = combineServices(optionServices, ...productServices)

  await deps.orders.updateOrderShippingMethods([
    { id: method.id, data: { ...(method.data ?? {}), [SERVICES_KEY]: services } },
  ])
  return services
}
