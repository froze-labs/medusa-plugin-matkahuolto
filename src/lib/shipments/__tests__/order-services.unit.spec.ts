import { saveOrderServices } from "../order-services"

const matkahuoltoOption = {
  id: "so_1",
  provider_id: "matkahuolto_matkahuolto",
  data: { id: "pickup_point_parcel", matkahuolto_services: { EK: true, SP1: false } },
}
const manualOption = { id: "so_2", provider_id: "manual_manual", data: { matkahuolto_services: { SP1: true } } }

function product(services: Record<string, boolean>) {
  return { variant: { product: { metadata: { matkahuolto_services: services } } } }
}

type Option = { id: string; provider_id: string; data: Record<string, unknown> }

function deps(order: Record<string, unknown> | undefined, options: Option[] = [matkahuoltoOption, manualOption]) {
  const graph = jest.fn(async ({ entity, filters }: { entity: string; filters: Record<string, unknown> }) => {
    if (entity === "order") return { data: order ? [order] : [] }
    const ids = ([] as unknown[]).concat(filters.id)
    return { data: options.filter((option) => ids.includes(option.id)) }
  })
  const updateOrderShippingMethods = jest.fn().mockResolvedValue([])
  return { query: { graph }, orders: { updateOrderShippingMethods } }
}

describe("saveOrderServices", () => {
  const order = {
    id: "order_1",
    items: [product({ IR18: true }), product({ EK: true })],
    shipping_methods: [{ id: "sm_1", shipping_option_id: "so_1", data: { pickup_point_id: "8149" } }],
  }

  it("saves the shipping option's and the products' services on the order", async () => {
    const d = deps(order)

    await expect(saveOrderServices("order_1", d)).resolves.toEqual(["EK", "IR18"])

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      {
        id: "sm_1",
        data: { pickup_point_id: "8149", matkahuolto_services: ["EK", "IR18"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} },
      },
    ])
  })

  it("saves which parcel to book from the shipping option, for a method without it", async () => {
    const homeOption = { id: "so_3", provider_id: "matkahuolto_matkahuolto", data: { id: "home_parcel" } }
    const d = deps({ ...order, shipping_methods: [{ id: "sm_3", shipping_option_id: "so_3", data: {} }] }, [homeOption])

    await saveOrderServices("order_1", d)

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      { id: "sm_3", data: { matkahuolto_services: ["EK", "IR18"], matkahuolto_product: "home_parcel", matkahuolto_dangerous_goods: {} } },
    ])
  })

  it("gives a home delivery's services as booked, without extended storage", async () => {
    const homeOption = { id: "so_3", provider_id: "matkahuolto_matkahuolto", data: { id: "home_parcel", matkahuolto_services: { SP1: true } } }
    const d = deps({ ...order, shipping_methods: [{ id: "sm_3", shipping_option_id: "so_3", data: {} }] }, [homeOption])

    await expect(saveOrderServices("order_1", d)).resolves.toEqual(["EK", "IR18"])
  })

  it("changes nothing on a method that has its services and parcel already", async () => {
    const d = deps({
      ...order,
      shipping_methods: [
        { id: "sm_1", shipping_option_id: "so_1", data: { matkahuolto_services: ["EK"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } },
      ],
    })

    await saveOrderServices("order_1", d)

    expect(d.orders.updateOrderShippingMethods).not.toHaveBeenCalled()
  })

  it("adds the parcel to a method that has its services but not the parcel", async () => {
    const d = deps({
      ...order,
      shipping_methods: [{ id: "sm_1", shipping_option_id: "so_1", data: { pickup_point_id: "8149", matkahuolto_services: ["EK"], matkahuolto_dangerous_goods: {} } }],
    })

    await saveOrderServices("order_1", d)

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      { id: "sm_1", data: { pickup_point_id: "8149", matkahuolto_services: ["EK"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } },
    ])
  })

  it("saves no parcel when the shipping option doesn't name one", async () => {
    const d = deps(order, [{ ...matkahuoltoOption, data: { matkahuolto_services: { EK: true } } }])

    await saveOrderServices("order_1", d)

    expect(d.orders.updateOrderShippingMethods.mock.calls[0][0][0].data).not.toHaveProperty("matkahuolto_product")
  })

  it("saves services only on the Matkahuolto shipping method", async () => {
    const d = deps({
      ...order,
      shipping_methods: [...order.shipping_methods, { id: "sm_2", shipping_option_id: "so_2", data: {} }],
    })

    await saveOrderServices("order_1", d)

    const updates = d.orders.updateOrderShippingMethods.mock.calls[0][0]
    expect(updates.map((update: { id: string }) => update.id)).toEqual(["sm_1"])
  })

  it("saves an empty list when nothing needs a service, so the order counts as worked out", async () => {
    const d = deps(
      { ...order, items: [product({})] },
      [{ ...matkahuoltoOption, data: { id: "pickup_point_parcel" } }]
    )

    await expect(saveOrderServices("order_1", d)).resolves.toEqual([])
    expect(d.orders.updateOrderShippingMethods.mock.calls[0][0][0].data.matkahuolto_services).toEqual([])
  })

  it("saves services on every Matkahuolto shipping method, each with its own option's", async () => {
    const lockerOption = {
      id: "so_3",
      provider_id: "matkahuolto_matkahuolto",
      data: { id: "pickup_point_parcel", matkahuolto_services: { SP1: true } },
    }
    const d = deps(
      {
        ...order,
        items: [product({ IR18: true })],
        shipping_methods: [
          ...order.shipping_methods,
          { id: "sm_3", shipping_option_id: "so_3", data: { pickup_point_id: "4001" } },
        ],
      },
      [matkahuoltoOption, lockerOption]
    )

    await expect(saveOrderServices("order_1", d)).resolves.toEqual(["EK", "SP1", "IR18"])

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      { id: "sm_1", data: { pickup_point_id: "8149", matkahuolto_services: ["EK", "IR18"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } },
      { id: "sm_3", data: { pickup_point_id: "4001", matkahuolto_services: ["SP1", "IR18"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } },
    ])
  })

  it("adds the services of items added later, never removing saved ones", async () => {
    const d = deps({
      ...order,
      items: [product({ IR18: true })],
      shipping_methods: [{ ...order.shipping_methods[0], data: { pickup_point_id: "8149", matkahuolto_services: ["SP1"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } }],
    })

    await expect(saveOrderServices("order_1", d, { addNewItems: true })).resolves.toEqual(["SP1", "IR18"])

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      { id: "sm_1", data: { pickup_point_id: "8149", matkahuolto_services: ["SP1", "IR18"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } },
    ])
  })

  it("saves nothing when items added later need no new service", async () => {
    const d = deps({
      ...order,
      items: [product({ IR18: true })],
      shipping_methods: [{ ...order.shipping_methods[0], data: { pickup_point_id: "8149", matkahuolto_services: ["IR18"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } }],
    })

    await expect(saveOrderServices("order_1", d, { addNewItems: true })).resolves.toEqual(["IR18"])
    expect(d.orders.updateOrderShippingMethods).not.toHaveBeenCalled()
  })

  it("keeps services already saved", async () => {
    const d = deps({
      ...order,
      shipping_methods: [{ ...order.shipping_methods[0], data: { pickup_point_id: "8149", matkahuolto_services: ["SP1"], matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {} } }],
    })

    await expect(saveOrderServices("order_1", d)).resolves.toEqual(["SP1"])
    expect(d.orders.updateOrderShippingMethods).not.toHaveBeenCalled()
  })

  it("skips items whose product is gone", async () => {
    const d = deps({ ...order, items: [{ variant: null }, { variant: { product: null } }, product({ IR20: true })] })

    await expect(saveOrderServices("order_1", d)).resolves.toEqual(["EK", "IR20"])
  })

  it("is null, and saves nothing, for an order without a Matkahuolto shipping method", async () => {
    const d = deps({ ...order, shipping_methods: [{ id: "sm_2", shipping_option_id: "so_2", data: {} }] })

    await expect(saveOrderServices("order_1", d)).resolves.toBeNull()
    expect(d.orders.updateOrderShippingMethods).not.toHaveBeenCalled()
  })

  it("is null for an order that doesn't exist", async () => {
    await expect(saveOrderServices("order_x", deps(undefined))).resolves.toBeNull()
  })
})
