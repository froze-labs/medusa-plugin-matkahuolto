import { isOutgoingProduct, methodProduct, PRODUCT_KEY, servicesForProduct } from "./products"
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
 * Works out the order's Matkahuolto additional services and saves them on each Matkahuolto
 * shipping method's data: that method's shipping option's services plus the order's products'.
 * Services already saved are kept, as they are what the order was placed with; with
 * `addNewItems`, the services of the order's current products are added to them, for items added
 * after the order was placed. Saved services are never removed.
 *
 * Returns all the order's services as they'd be booked, or null when it has no Matkahuolto shipping method.
 */
export async function saveOrderServices(
  orderId: string,
  deps: { query: GraphQuery; orders: OrderShippingMethods },
  { addNewItems = false }: { addNewItems?: boolean } = {}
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
  const matkahuoltoMethods = methods.filter((m) => matkahuoltoOptions.has(m.shipping_option_id!))
  if (matkahuoltoMethods.length === 0) return null

  const productServices = combineServices(
    ...(order.items ?? []).map((item) => selectedServices(item?.variant?.product?.metadata?.[SERVICES_KEY]))
  )

  const updates: { id: string; data: Record<string, unknown> }[] = []
  const all: AdditionalServiceCode[][] = []
  for (const method of matkahuoltoMethods) {
    const saved = savedServices(method.data)
    let services: AdditionalServiceCode[]
    if (saved && !addNewItems) {
      services = saved
    } else if (saved) {
      services = combineServices(saved, productServices)
    } else {
      const option = matkahuoltoOptions.get(method.shipping_option_id!)
      services = combineServices(selectedServices(option?.data?.[SERVICES_KEY]), productServices)
    }
    // Booking reads which parcel to book from the method: it is saved here too, from the shipping
    // option, for methods that didn't get it at checkout.
    const optionProduct = matkahuoltoOptions.get(method.shipping_option_id!)?.data?.id
    const product = method.data?.[PRODUCT_KEY] === undefined && isOutgoingProduct(optionProduct) ? optionProduct : undefined
    // Given back as booked: a home delivery or business parcel drops extended storage.
    const booked = methodProduct({ ...(method.data ?? {}), ...(product ? { [PRODUCT_KEY]: product } : {}) })
    all.push(booked ? servicesForProduct(booked, services) : services)
    if (!saved || services.join() !== saved.join() || product) {
      updates.push({
        id: method.id,
        data: { ...(method.data ?? {}), [SERVICES_KEY]: services, ...(product ? { [PRODUCT_KEY]: product } : {}) },
      })
    }
  }

  if (updates.length > 0) {
    await deps.orders.updateOrderShippingMethods(updates)
  }
  return combineServices(...all)
}
