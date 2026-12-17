import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import handler, { config } from "../matkahuolto-order-edit-services"

function container(savedServices: string[]) {
  const updateOrderShippingMethods = jest.fn().mockResolvedValue([])
  const graph = jest.fn(async ({ entity }: { entity: string }) =>
    entity === "order"
      ? {
          data: [
            {
              id: "order_1",
              items: [{ variant: { product: { metadata: { matkahuolto_services: { IR18: true } } } } }],
              shipping_methods: [
                { id: "sm_1", shipping_option_id: "so_1", data: { pickup_point_id: "8149", matkahuolto_services: savedServices, matkahuolto_dangerous_goods: {} } },
              ],
            },
          ],
        }
      : { data: [{ id: "so_1", provider_id: "matkahuolto_matkahuolto", data: {} }] }
  )
  const logger = { error: jest.fn() }
  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [Modules.ORDER]: { updateOrderShippingMethods },
    [ContainerRegistrationKeys.LOGGER]: logger,
  }
  return { resolve: (key: string) => services[key], updateOrderShippingMethods, logger }
}

describe("order edit subscriber", () => {
  it("listens for confirmed order edits", () => {
    expect(config.event).toBe("order-edit.confirmed")
  })

  it("adds the services of items added in the edit to the order's saved services", async () => {
    const c = container(["EK"])

    await handler({ event: { data: { order_id: "order_1" } }, container: c } as any)

    expect(c.updateOrderShippingMethods).toHaveBeenCalledWith([
      { id: "sm_1", data: { pickup_point_id: "8149", matkahuolto_services: ["EK", "IR18"], matkahuolto_dangerous_goods: {} } },
    ])
  })
})
