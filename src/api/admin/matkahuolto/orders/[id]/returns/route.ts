import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { returnParcel } from "../../../../../../lib/returns/return-status"

type ReturnRecord = {
  id: string
  fulfillments?: { id: string; provider_id?: string | null; data?: Record<string, unknown> | null; canceled_at?: unknown }[] | null
}

/** The order's Matkahuolto return parcels, for the order page. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "return",
    fields: ["id", "fulfillments.id", "fulfillments.provider_id", "fulfillments.data", "fulfillments.canceled_at"],
    filters: { order_id: req.params.id },
  })

  const returns = (data as ReturnRecord[]).flatMap((record) =>
    (record.fulfillments ?? [])
      .filter((f) => /^matkahuolto_/.test(f.provider_id ?? ""))
      .flatMap((f) => {
        const parcel = returnParcel(f)
        return parcel ? [{ return_id: record.id, ...parcel, canceled: Boolean(f.canceled_at) }] : []
      })
  )
  res.json({ returns })
}
