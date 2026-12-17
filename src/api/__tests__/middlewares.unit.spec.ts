import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { checkStoreReturn } from "../../lib/returns/store-return-check"
import { refreshOrderDangerousGoods } from "../../lib/shipments/order-dangerous-goods"
import config, { refreshDangerousGoodsBeforeFulfilment, storeReturnGuard } from "../middlewares"

jest.mock("../../lib/returns/store-return-check", () => ({ checkStoreReturn: jest.fn() }))
jest.mock("../../lib/shipments/order-dangerous-goods", () => ({ refreshOrderDangerousGoods: jest.fn() }))
jest.mock("../../lib/plugin-options", () => ({ getPluginOptions: jest.fn(() => ({ fake: "options" })) }))

const query = { graph: jest.fn() }
const req = {
  body: { order_id: "order_1" },
  scope: { resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? query : undefined) },
} as any

describe("store returns guard", () => {
  it("runs before Medusa creates a storefront return", () => {
    expect(config.routes).toContainEqual({
      matcher: "/store/returns",
      methods: ["POST"],
      middlewares: [storeReturnGuard],
    })
  })

  it("lets an accepted return through", async () => {
    ;(checkStoreReturn as jest.Mock).mockResolvedValue(undefined)
    const next = jest.fn()

    await storeReturnGuard(req, {} as any, next)

    expect(checkStoreReturn).toHaveBeenCalledWith({ order_id: "order_1" }, { query, options: { fake: "options" } })
    expect(next).toHaveBeenCalledWith()
  })

  it("passes a refusal on to Medusa's error handler", async () => {
    const refusal = new Error("refused")
    ;(checkStoreReturn as jest.Mock).mockRejectedValue(refusal)
    const next = jest.fn()

    await storeReturnGuard(req, {} as any, next)

    expect(next).toHaveBeenCalledWith(refusal)
  })
})

describe("dangerous goods refresh before Medusa's own fulfillment", () => {

  it("runs before Medusa creates a fulfillment from the admin", () => {
    expect(config.routes).toContainEqual({
      matcher: "/admin/orders/:id/fulfillments",
      methods: ["POST"],
      middlewares: [refreshDangerousGoodsBeforeFulfilment],
    })
  })

  it("refreshes the order's dangerous goods, then lets Medusa go on", async () => {
    const spy = (refreshOrderDangerousGoods as jest.Mock).mockResolvedValue({})
    const orders = { updateOrderShippingMethods: jest.fn() }
    const adminReq = {
      params: { id: "order_9" },
      scope: { resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? query : orders) },
    } as any
    const next = jest.fn()

    await refreshDangerousGoodsBeforeFulfilment(adminReq, {} as any, next)

    expect(spy).toHaveBeenCalledWith("order_9", { query, orders })
    expect(next).toHaveBeenCalledWith()
  })

  it("passes a failed refresh on to Medusa's error handler", async () => {
    const failure = new Error("db down")
    ;(refreshOrderDangerousGoods as jest.Mock).mockRejectedValue(failure)
    const next = jest.fn()

    await refreshDangerousGoodsBeforeFulfilment(
      { params: { id: "order_9" }, scope: { resolve: () => ({}) } } as any,
      {} as any,
      next
    )

    expect(next).toHaveBeenCalledWith(failure)
  })
})
