import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { saveOrderServices } from "../../../../../../lib/shipments/order-services"

/**
 * Works out and saves the order's Matkahuolto additional services when they weren't saved when
 * the order was placed, e.g. for orders placed before the plugin offered them. Services already
 * saved are kept.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const services = await saveOrderServices(req.params.id, {
    query: req.scope.resolve(ContainerRegistrationKeys.QUERY),
    orders: req.scope.resolve(Modules.ORDER),
  })
  if (!services) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Order ${req.params.id} has no Matkahuolto shipping method`
    )
  }
  res.json({ services })
}
