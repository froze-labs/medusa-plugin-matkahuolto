import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { markLabelPrinted } from "../../../../../../lib/labels/print"
import { labelDownloadUrl } from "../../../../../../lib/shipments/labels"

/**
 * A short-lived download link for the label of a fulfillment booked with Matkahuolto. Admin only:
 * labels show the customer's name and address. The label is marked printed, so it isn't printed
 * again with the labels of other orders.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "fulfillment",
    fields: ["id", "data"],
    filters: { id: req.params.id },
  })
  const fulfillment = data[0] as { id: string; data?: Record<string, unknown> | null } | undefined
  if (!fulfillment) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Fulfillment ${req.params.id} was not found`)
  }

  const url = await labelDownloadUrl(fulfillment.data, req.scope.resolve(Modules.FILE))
  await markLabelPrinted(fulfillment, req.scope.resolve(Modules.FULFILLMENT), new Date())
  res.json({ url })
}
