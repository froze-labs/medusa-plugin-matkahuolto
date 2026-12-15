import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { labelDownloadUrl } from "../../../../../lib/shipments/labels"
import { returnParcel } from "../../../../../lib/returns/return-status"

/**
 * A return's Matkahuolto return parcel, for the storefront to show the customer: the activation
 * code, the shipment number and a short-lived label link once it is booked.
 *
 * As with Medusa's own POST /store/returns, knowing the return's id is what grants access: only
 * the storefront that created the return was given it.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "return",
    fields: ["id", "fulfillments.id", "fulfillments.provider_id", "fulfillments.data", "fulfillments.canceled_at"],
    filters: { id: req.params.id },
  })
  const record = data[0] as
    | { id: string; fulfillments?: { id: string; provider_id?: string | null; data?: Record<string, unknown> | null; canceled_at?: unknown }[] | null }
    | undefined

  const fulfillment = (record?.fulfillments ?? []).find(
    (f) => /^matkahuolto_/.test(f.provider_id ?? "") && !f.canceled_at && returnParcel(f)
  )
  const parcel = fulfillment && returnParcel(fulfillment)
  if (!record || !fulfillment || !parcel) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Return ${req.params.id} has no Matkahuolto return parcel`)
  }

  // The reason for a failed booking stays in the admin: it may mention the shop's own details.
  res.json({
    return_id: record.id,
    status: parcel.status,
    ...(parcel.activation_code ? { activation_code: parcel.activation_code } : {}),
    ...(parcel.shipment_number ? { shipment_number: parcel.shipment_number } : {}),
    ...(parcel.has_label ? { label_url: await labelDownloadUrl(fulfillment.data, req.scope.resolve(Modules.FILE)) } : {}),
  })
}
