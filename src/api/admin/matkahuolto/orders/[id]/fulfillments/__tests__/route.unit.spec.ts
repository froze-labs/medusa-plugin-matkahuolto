import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { checkMultiParcelRequest, prepareMultiParcel } from "../../../../../../../lib/shipments/multi-parcel"
import { refreshOrderDangerousGoods } from "../../../../../../../lib/shipments/order-dangerous-goods"
import { GET, POST } from "../route"

jest.mock("../../../../../../../lib/shipments/multi-parcel", () => ({
  prepareMultiParcel: jest.fn(),
  checkMultiParcelRequest: jest.fn(),
}))
jest.mock("../../../../../../../lib/shipments/order-dangerous-goods", () => ({ refreshOrderDangerousGoods: jest.fn() }))
jest.mock("../../../../../../../lib/plugin-options", () => ({
  getPluginOptions: jest.fn(() => ({ booking: { weightUnit: "g" } })),
}))
const run = jest.fn()
jest.mock("@medusajs/medusa/core-flows", () => ({ createOrderFulfillmentWorkflow: jest.fn(() => ({ run })) }))

const query = { graph: jest.fn() }
const orders = { updateOrderShippingMethods: jest.fn() }
const box = { weight_kg: 1, length_cm: 30, width_cm: 20, height_cm: 15 }
const body = { location_id: "sloc_1", items: [{ id: "a", quantity: 2 }], parcels: [box, box] }
const request = (extra: Record<string, unknown> = {}) =>
  ({
    params: { id: "order_1" },
    auth_context: { actor_id: "user_1" },
    body,
    scope: {
      resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? query : key === Modules.ORDER ? orders : undefined),
    },
    ...extra,
  }) as any
const response = () => {
  const res: any = {}
  res.json = jest.fn(() => res)
  return res
}

describe("multi-parcel fulfillment route", () => {
  beforeEach(() => jest.clearAllMocks())

  it("gives what the drawer needs", async () => {
    ;(prepareMultiParcel as jest.Mock).mockResolvedValue({ multi_parcel: { available: true } })
    const res = response()
    await GET(request(), res)
    expect(prepareMultiParcel).toHaveBeenCalledWith("order_1", { query, weightUnit: "g" })
    expect(res.json).toHaveBeenCalledWith({ multi_parcel: { available: true } })
  })

  it("checks the request, refreshes dangerous goods, then creates the fulfillment with the parcels", async () => {
    const calls: string[] = []
    ;(checkMultiParcelRequest as jest.Mock).mockImplementation(async () => (calls.push("check"), { ...body, shipping_option_id: "so_1" }))
    ;(refreshOrderDangerousGoods as jest.Mock).mockImplementation(async () => (calls.push("refresh"), {}))
    run.mockImplementation(async () => (calls.push("run"), { result: { id: "ful_1" } }))
    const res = response()

    await POST(request(), res)

    expect(calls).toEqual(["check", "refresh", "run"])
    expect(refreshOrderDangerousGoods).toHaveBeenCalledWith("order_1", { query, orders })
    expect(run).toHaveBeenCalledWith({
      input: {
        order_id: "order_1",
        location_id: "sloc_1",
        items: [{ id: "a", quantity: 2 }],
        created_by: "user_1",
        shipping_option_id: "so_1",
        additional_data: { matkahuolto_parcels: [box, box] },
      },
    })
    expect(res.json).toHaveBeenCalledWith({ fulfillment: { id: "ful_1" } })
  })

  it("creates nothing when the request is refused", async () => {
    ;(checkMultiParcelRequest as jest.Mock).mockRejectedValue(new Error("refused"))
    await expect(POST(request(), response())).rejects.toThrow("refused")
    expect(run).not.toHaveBeenCalled()
  })
})
