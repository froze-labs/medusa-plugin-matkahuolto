import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { createOrderFulfillmentWorkflow } from "@medusajs/medusa/core-flows"
import { getPluginOptions } from "../../../../../../lib/plugin-options"
import { checkMultiParcelRequest, prepareMultiParcel } from "../../../../../../lib/shipments/multi-parcel"
import { refreshOrderDangerousGoods } from "../../../../../../lib/shipments/order-dangerous-goods"

function weightUnit(req: AuthenticatedMedusaRequest) {
  const booking = getPluginOptions(req.scope).booking
  if (!booking) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Booking with Matkahuolto isn't set up, so shipments can't be sent in several parcels"
    )
  }
  return booking.weightUnit
}

/** What the "Ship in several parcels" drawer needs to show for the order. */
export async function GET(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  res.json(await prepareMultiParcel(req.params.id, { query, weightUnit: weightUnit(req) }))
}

/**
 * Creates a fulfillment booked with Matkahuolto in the packer's parcels. The parcels reach the
 * provider through Medusa's fulfillment workflow as `additional_data.matkahuolto_parcels`.
 */
export async function POST(req: AuthenticatedMedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const orderId = req.params.id
  const request = await checkMultiParcelRequest(orderId, req.body, { query, weightUnit: weightUnit(req) })
  await refreshOrderDangerousGoods(orderId, { query, orders: req.scope.resolve(Modules.ORDER) })

  const { result } = await createOrderFulfillmentWorkflow(req.scope).run({
    input: {
      order_id: orderId,
      location_id: request.location_id,
      items: request.items,
      created_by: req.auth_context?.actor_id,
      // Medusa otherwise takes the order's first shipping method, which may not be Matkahuolto's.
      shipping_option_id: request.shipping_option_id,
      additional_data: { matkahuolto_parcels: request.parcels },
    },
  })
  res.json({ fulfillment: result })
}
