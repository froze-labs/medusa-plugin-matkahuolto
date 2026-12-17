import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { bookReturn, returnBookingDeps } from "../lib/returns/book-return"

/**
 * Books the Matkahuolto return parcel of a new return. Medusa gives the plugin no customer when it
 * creates the return's fulfillment, so the parcel is booked here, once the return exists. A failed
 * booking is saved on the return, where the order page offers "Book again".
 */
export default async function matkahuoltoReturnBooking({
  event: { data },
  container,
}: SubscriberArgs<{ order_id: string; return_id: string }>) {
  try {
    await bookReturn(data.return_id, returnBookingDeps(container))
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `Matkahuolto: could not book the return parcel of return ${data.return_id}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
  }
}

export const config: SubscriberConfig = {
  event: "order.return_requested",
}
