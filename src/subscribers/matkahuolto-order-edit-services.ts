import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { saveOrderServices } from "../lib/shipments/order-services"

/**
 * After an order edit, adds the services that items added in the edit need, so a product added
 * later, e.g. an age-restricted one, isn't shipped without its service. Services the order was
 * placed with are never removed.
 */
export default async function matkahuoltoOrderEditServices({
  event: { data },
  container,
}: SubscriberArgs<{ order_id: string }>) {
  try {
    await saveOrderServices(
      data.order_id,
      {
        query: container.resolve(ContainerRegistrationKeys.QUERY),
        orders: container.resolve(Modules.ORDER),
      },
      { addNewItems: true }
    )
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Matkahuolto: could not update additional services after editing order ${data.order_id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
  }
}

export const config: SubscriberConfig = {
  event: "order-edit.confirmed",
}
