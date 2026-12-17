import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { LABEL_FULFILLMENT_FIELDS, LABEL_LIST_DAYS, labelRows } from "../../../../lib/labels/batch"

/**
 * The outgoing Matkahuolto shipments of the last 30 days, for printing their labels.
 * `?printed=false` (default) lists those whose label isn't printed yet, `?printed=all` all of them.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const printed = req.query.printed ?? "false"
  if (printed !== "false" && printed !== "all") {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "printed must be false or all")
  }

  const since = new Date(Date.now() - LABEL_LIST_DAYS * 24 * 60 * 60 * 1000)
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "fulfillment",
    fields: LABEL_FULFILLMENT_FIELDS,
    // The provider filter keeps other providers' fulfillments out of the query; toLabelRow checks
    // the exact prefix, as `_` is a wildcard in LIKE.
    filters: { provider_id: { $like: "matkahuolto_%" }, created_at: { $gte: since }, canceled_at: null },
  })

  res.json({ labels: labelRows(data as any, { printed }) })
}
