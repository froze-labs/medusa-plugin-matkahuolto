import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { printLabels } from "../../../../../lib/labels/print"

/**
 * One PDF of the labels of `fulfillment_ids` (1 to 100), in ascending order number. The labels
 * are marked printed. The PDF is sent straight back and not stored: labels show customers'
 * names and addresses.
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const ids = (req.body as { fulfillment_ids?: unknown } | undefined)?.fulfillment_ids
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string")) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "fulfillment_ids must be a list of fulfillment ids")
  }

  const pdf = await printLabels(ids, {
    query: req.scope.resolve(ContainerRegistrationKeys.QUERY),
    files: req.scope.resolve(Modules.FILE),
    fulfillments: req.scope.resolve(Modules.FULFILLMENT),
    logger: req.scope.resolve(ContainerRegistrationKeys.LOGGER),
  })

  res.setHeader("Content-Type", "application/pdf")
  res.setHeader("Content-Disposition", 'attachment; filename="matkahuolto-labels.pdf"')
  res.send(Buffer.from(pdf))
}
