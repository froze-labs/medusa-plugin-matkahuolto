import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { saveOrderServices } from "../lib/shipments/order-services"

/**
 * Saves a new order's Matkahuolto additional services, worked out from the cart it was placed
 * with, so the booking adds exactly those. If this fails, the order page offers to work them out.
 */
export default async function matkahuoltoOrderServices({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  try {
    await saveOrderServices(data.id, {
      query: container.resolve(ContainerRegistrationKeys.QUERY),
      orders: container.resolve(Modules.ORDER),
    })
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Matkahuolto: could not work out additional services for order ${data.id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
