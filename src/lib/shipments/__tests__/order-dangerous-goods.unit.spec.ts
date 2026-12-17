import { refreshOrderDangerousGoods, savedDangerousGoods } from "../order-dangerous-goods"
import { saveOrderServices } from "../order-services"

const LQ = { type: "LQ", unCode: "1266", adrClass: "3", description: "PERFUMERY PRODUCTS", weightPerUnitKg: 0.5 }
const matkahuoltoOption = { id: "so_1", provider_id: "matkahuolto_matkahuolto", data: { id: "pickup_point_parcel" } }
const manualOption = { id: "so_2", provider_id: "manual_manual", data: {} }

const item = (id: string, metadata: Record<string, unknown> | null) => ({
  variant: { product: { id, title: `Product ${id}`, metadata } },
})

function deps(order: Record<string, unknown> | undefined) {
  const graph = jest.fn(async ({ entity, filters }: { entity: string; filters: Record<string, unknown> }) => {
    if (entity === "order") return { data: order ? [order] : [] }
    const ids = ([] as unknown[]).concat(filters.id)
    return { data: [matkahuoltoOption, manualOption].filter((option) => ids.includes(option.id)) }
  })
  const updateOrderShippingMethods = jest.fn().mockResolvedValue([])
  return { query: { graph }, orders: { updateOrderShippingMethods } }
}

const method = (id: string, data: Record<string, unknown> = {}, option = "so_1") => ({ id, shipping_option_id: option, data })

describe("refreshOrderDangerousGoods", () => {
  it("copies the products' dangerous-goods details onto the shipping method", async () => {
    const d = deps({
      id: "order_1",
      items: [item("prod_1", { matkahuolto_dangerous_goods: LQ }), item("prod_2", {})],
      shipping_methods: [method("sm_1", { pickup_point_id: "8149", matkahuolto_services: ["EK"] })],
    })

    await expect(refreshOrderDangerousGoods("order_1", d)).resolves.toEqual({ prod_1: LQ })

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      {
        id: "sm_1",
        data: { pickup_point_id: "8149", matkahuolto_services: ["EK"], matkahuolto_dangerous_goods: { prod_1: LQ } },
      },
    ])
  })

  it("writes an empty map for an order without dangerous goods", async () => {
    const d = deps({ id: "order_1", items: [item("prod_2", null)], shipping_methods: [method("sm_1")] })

    await refreshOrderDangerousGoods("order_1", d)

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([{ id: "sm_1", data: { matkahuolto_dangerous_goods: {} } }])
  })

  it("writes the map to every Matkahuolto method", async () => {
    const d = deps({
      id: "order_1",
      items: [item("prod_1", { matkahuolto_dangerous_goods: LQ })],
      shipping_methods: [method("sm_1"), method("sm_2"), method("sm_3", {}, "so_2")],
    })

    await refreshOrderDangerousGoods("order_1", d)

    const updates = d.orders.updateOrderShippingMethods.mock.calls[0][0] as { id: string }[]
    expect(updates.map((u) => u.id)).toEqual(["sm_1", "sm_2"])
  })

  it("replaces a stale entry", async () => {
    const d = deps({
      id: "order_1",
      items: [item("prod_1", { matkahuolto_dangerous_goods: { type: "none" } })],
      shipping_methods: [method("sm_1", { matkahuolto_dangerous_goods: { prod_1: LQ } })],
    })

    await expect(refreshOrderDangerousGoods("order_1", d)).resolves.toEqual({})
    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([{ id: "sm_1", data: { matkahuolto_dangerous_goods: {} } }])
  })

  it("marks malformed details as invalid", async () => {
    const d = deps({
      id: "order_1",
      items: [item("prod_1", { matkahuolto_dangerous_goods: { type: "LQ" } })],
      shipping_methods: [method("sm_1")],
    })

    await expect(refreshOrderDangerousGoods("order_1", d)).resolves.toEqual({ prod_1: "invalid" })
  })

  it("is null for an order without a Matkahuolto method", async () => {
    const d = deps({ id: "order_1", items: [], shipping_methods: [method("sm_3", {}, "so_2")] })

    await expect(refreshOrderDangerousGoods("order_1", d)).resolves.toBeNull()
    expect(d.orders.updateOrderShippingMethods).not.toHaveBeenCalled()
  })
})

describe("saveOrderServices", () => {
  it("also saves the order's dangerous goods", async () => {
    const d = deps({
      id: "order_1",
      items: [item("prod_1", { matkahuolto_dangerous_goods: LQ })],
      shipping_methods: [method("sm_1", { matkahuolto_services: [], matkahuolto_product: "pickup_point_parcel" })],
    })

    await saveOrderServices("order_1", d)

    expect(d.orders.updateOrderShippingMethods).toHaveBeenCalledWith([
      expect.objectContaining({ id: "sm_1", data: expect.objectContaining({ matkahuolto_dangerous_goods: { prod_1: LQ } }) }),
    ])
  })
})

describe("savedDangerousGoods", () => {
  it("reads the map saved on the method", () => {
    expect(savedDangerousGoods({ matkahuolto_dangerous_goods: { prod_1: LQ, prod_2: "invalid" } })).toEqual({
      prod_1: LQ,
      prod_2: "invalid",
    })
  })

  it("is null when the method has no map", () => {
    expect(savedDangerousGoods({})).toBeNull()
    expect(savedDangerousGoods(null)).toBeNull()
    expect(savedDangerousGoods({ matkahuolto_dangerous_goods: "x" })).toBeNull()
  })

  it("re-checks each saved entry", () => {
    expect(savedDangerousGoods({ matkahuolto_dangerous_goods: { prod_1: { type: "LQ" } } })).toEqual({ prod_1: "invalid" })
  })
})
