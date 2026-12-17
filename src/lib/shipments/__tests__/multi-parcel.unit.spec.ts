import { checkMultiParcelRequest, prepareMultiParcel } from "../multi-parcel"

const LQ = { type: "LQ", unCode: "1266", adrClass: "3", description: "PERFUMERY PRODUCTS", weightPerUnitKg: 0.5 }
const item = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Variant ${id}`,
  product_title: `Product ${id}`,
  quantity: 3,
  requires_shipping: true,
  detail: { fulfilled_quantity: 1 },
  variant: { weight: 400, product: { id: `prod_${id}`, metadata: {}, shipping_profile: { id: "sp_1" } } },
  ...over,
})
const option = {
  id: "so_1",
  provider_id: "matkahuolto_matkahuolto",
  shipping_profile_id: "sp_1",
  data: { id: "home_parcel" },
  service_zone: { fulfillment_set: { location: { id: "sloc_1", name: "Warehouse" } } },
}

function deps(order: Record<string, unknown>, options = [option]) {
  const graph = jest.fn(async ({ entity, filters }: { entity: string; filters: Record<string, unknown> }) => {
    if (entity === "order") return { data: [order] }
    const ids = ([] as unknown[]).concat(filters.id)
    return { data: options.filter((o) => ids.includes(o.id)) }
  })
  return { query: { graph }, weightUnit: "g" as const }
}

const order = (items: unknown[], data: Record<string, unknown> = { matkahuolto_product: "home_parcel" }) => ({
  id: "order_1",
  items,
  shipping_methods: [{ id: "sm_1", shipping_option_id: "so_1", data }],
})

describe("prepareMultiParcel", () => {
  it("lists what is waiting to be fulfilled, with weights in kilograms", async () => {
    const result = await prepareMultiParcel("order_1", deps(order([item("a")])))
    expect(result).toEqual({
      multi_parcel: { available: true },
      product_name: "Matkahuolto home delivery",
      locations: [{ id: "sloc_1", name: "Warehouse" }],
      items: [{ id: "a", title: "Product a", quantity: 2, weight_kg: 0.4, dangerous: false }],
    })
  })

  it("weights a kit line once", async () => {
    const kit = item("k", {
      variant: {
        weight: 1000,
        inventory_items: [{ required_quantity: 2, inventory: { id: "inv_1" } }],
        product: { id: "prod_k", metadata: {}, shipping_profile: { id: "sp_1" } },
      },
    })
    const result = await prepareMultiParcel("order_1", deps(order([kit])))
    expect(result.items[0]).toMatchObject({ quantity: 2, weight_kg: 1 })
  })

  it("leaves out fulfilled items and items of other shipping profiles", async () => {
    const done = item("done", { detail: { fulfilled_quantity: 3 } })
    const other = item("other", {
      variant: { weight: 1, product: { id: "prod_o", metadata: {}, shipping_profile: { id: "sp_2" } } },
    })
    const digital = item("digital", { requires_shipping: false })
    const result = await prepareMultiParcel("order_1", deps(order([item("a"), done, other, digital])))
    expect(result.items.map((i) => i.id)).toEqual(["a"])
  })

  it("flags dangerous goods from the products' current details", async () => {
    const perfume = item("p", { variant: { weight: 200, product: { id: "prod_p", metadata: { matkahuolto_dangerous_goods: LQ }, shipping_profile: { id: "sp_1" } } } })
    const result = await prepareMultiParcel("order_1", deps(order([perfume])))
    expect(result.items[0].dangerous).toBe(true)
  })

  it("has no weight for a product without one", async () => {
    const light = item("l", { variant: { weight: null, product: { id: "prod_l", metadata: {}, shipping_profile: { id: "sp_1" } } } })
    expect((await prepareMultiParcel("order_1", deps(order([light])))).items[0].weight_kg).toBeNull()
  })

  it("isn't available for a letterbox parcel", async () => {
    const letterbox = { ...option, data: { id: "xxs_letterbox" } }
    const result = await prepareMultiParcel(
      "order_1",
      deps(order([item("a")], { matkahuolto_product: "xxs_letterbox" }), [letterbox])
    )
    expect(result.multi_parcel).toEqual({
      available: false,
      reason: "Matkahuolto XXS letterbox parcel is always one parcel, so it can't be sent in several parcels",
    })
  })

  it("isn't available when nothing is waiting", async () => {
    const result = await prepareMultiParcel("order_1", deps(order([item("a", { detail: { fulfilled_quantity: 3 } })])))
    expect(result.multi_parcel).toEqual({ available: false, reason: "Nothing in this order is waiting to be fulfilled" })
  })

  it("refuses an order without a Matkahuolto shipping method", async () => {
    await expect(prepareMultiParcel("order_1", deps(order([item("a")]), []))).rejects.toThrow(
      "Order order_1 has no Matkahuolto shipping method"
    )
  })
})

describe("checkMultiParcelRequest", () => {
  const perfume = item("p", { variant: { weight: 200, product: { id: "prod_p", metadata: { matkahuolto_dangerous_goods: LQ }, shipping_profile: { id: "sp_1" } } } })
  const box = { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 15 }
  const body = (items: { id: string; quantity: number }[]) => ({ location_id: "sloc_1", items, parcels: [box, box] })

  it("accepts items waiting to be fulfilled, naming the Matkahuolto shipping option", async () => {
    await expect(checkMultiParcelRequest("order_1", body([{ id: "a", quantity: 2 }]), deps(order([item("a")])))).resolves.toEqual({
      ...body([{ id: "a", quantity: 2 }]),
      shipping_option_id: "so_1",
    })
  })

  it("uses the Matkahuolto method when another method comes first", async () => {
    const manual = { id: "so_manual", provider_id: "manual_manual", shipping_profile_id: "sp_2", data: {} }
    const twoMethods = {
      ...order([item("a")]),
      shipping_methods: [
        { id: "sm_0", shipping_option_id: "so_manual", data: {} },
        { id: "sm_1", shipping_option_id: "so_1", data: { matkahuolto_product: "home_parcel" } },
      ],
    }
    const result = await checkMultiParcelRequest("order_1", body([{ id: "a", quantity: 2 }]), deps(twoMethods, [manual as unknown as typeof option, option]))
    expect(result.shipping_option_id).toBe("so_1")
  })

  it("refuses a stock location the shipping option doesn't ship from", async () => {
    await expect(
      checkMultiParcelRequest("order_1", { ...body([{ id: "a", quantity: 1 }]), location_id: "sloc_other" }, deps(order([item("a")])))
    ).rejects.toThrow("Matkahuolto home delivery doesn't ship from that stock location")
  })

  it("refuses one parcel", async () => {
    await expect(
      checkMultiParcelRequest("order_1", { ...body([{ id: "a", quantity: 1 }]), parcels: [box] }, deps(order([item("a")])))
    ).rejects.toThrow("Invalid request")
  })

  it("refuses dangerous goods", async () => {
    await expect(checkMultiParcelRequest("order_1", body([{ id: "p", quantity: 1 }]), deps(order([perfume])))).rejects.toThrow(
      "Dangerous goods can only be sent in a one-parcel shipment. Fulfil Product p on its own with Medusa's Create fulfillment."
    )
  })

  it("refuses more than is waiting", async () => {
    await expect(checkMultiParcelRequest("order_1", body([{ id: "a", quantity: 3 }]), deps(order([item("a")])))).rejects.toThrow(
      "Only 2 of Product a are waiting to be fulfilled"
    )
  })

  it("refuses an item that isn't waiting", async () => {
    await expect(checkMultiParcelRequest("order_1", body([{ id: "x", quantity: 1 }]), deps(order([item("a")])))).rejects.toThrow(
      "Item x isn't waiting to be fulfilled with this Matkahuolto shipment"
    )
  })

  it("refuses a product that is always one parcel", async () => {
    const letterbox = { ...option, data: { id: "xxs_letterbox" } }
    await expect(
      checkMultiParcelRequest("order_1", body([{ id: "a", quantity: 1 }]), deps(order([item("a")], { matkahuolto_product: "xxs_letterbox" }), [letterbox]))
    ).rejects.toThrow("always one parcel")
  })
})
