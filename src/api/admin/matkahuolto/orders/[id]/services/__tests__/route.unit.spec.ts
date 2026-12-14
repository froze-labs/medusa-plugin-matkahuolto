import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { POST } from "../route"

function request(order: Record<string, unknown> | undefined) {
  const graph = jest.fn(async ({ entity }: { entity: string }) =>
    entity === "order"
      ? { data: order ? [order] : [] }
      : { data: [{ id: "so_1", provider_id: "matkahuolto_matkahuolto", data: { matkahuolto_services: { EK: true } } }] }
  )
  const orders = { updateOrderShippingMethods: jest.fn().mockResolvedValue([]) }
  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [Modules.ORDER]: orders,
  }
  const req = { params: { id: "order_1" }, scope: { resolve: (key: string) => services[key] } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any, orders }
}

describe("POST /admin/matkahuolto/orders/:id/services", () => {
  it("works out and saves the services of an order placed without them", async () => {
    const { req, res, orders } = request({
      id: "order_1",
      items: [],
      shipping_methods: [{ id: "sm_1", shipping_option_id: "so_1", data: { pickup_point_id: "8149" } }],
    })

    await POST(req, res)

    expect(res.json).toHaveBeenCalledWith({ services: ["EK"] })
    expect(orders.updateOrderShippingMethods).toHaveBeenCalled()
  })

  it("answers 404 for an order without a Matkahuolto shipping method", async () => {
    const { req, res } = request(undefined)

    await expect(POST(req, res)).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })
})
