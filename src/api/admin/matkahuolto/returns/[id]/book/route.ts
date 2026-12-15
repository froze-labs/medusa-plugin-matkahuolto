import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { bookReturn, returnBookingDeps } from "../../../../../../lib/returns/book-return"

/**
 * Books the return's Matkahuolto return parcel again, after a booking failed or never ran. A
 * parcel already booked is left as it is.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const bookings = await bookReturn(req.params.id, returnBookingDeps(req.scope))
  if (!bookings) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Return ${req.params.id} has no Matkahuolto return parcel`
    )
  }
  res.json({ bookings })
}
