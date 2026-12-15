import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { checkStoreReturn } from "../../lib/returns/store-return-check"
import config, { storeReturnGuard } from "../middlewares"

jest.mock("../../lib/returns/store-return-check", () => ({ checkStoreReturn: jest.fn() }))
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
