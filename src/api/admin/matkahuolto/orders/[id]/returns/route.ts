import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { returnParcel } from "../../../../../../lib/returns/return-status"

type ReturnRecord = {
  id: string
  claim_id?: string | null
  exchange_id?: string | null
  fulfillments?: {
    id: string
    provider_id?: string | null
    data?: Record<string, unknown> | null
    canceled_at?: unknown
    created_at?: string | Date | null
  }[] | null
}

/** The order's Matkahuolto return parcels, for the order page. */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "return",
    fields: ["id", "claim_id", "exchange_id", "fulfillments.id", "fulfillments.provider_id", "fulfillments.data", "fulfillments.canceled_at", "fulfillments.created_at"],
    filters: { order_id: req.params.id },
  })

  const returns = (data as ReturnRecord[]).flatMap((record) =>
    (record.fulfillments ?? [])
      .filter((f) => /^matkahuolto_/.test(f.provider_id ?? ""))
      .flatMap((f) => {
        const parcel = returnParcel(f)
        if (!parcel) return []
        // Claims and exchanges never trigger the booking, so a waiting parcel would wait forever.
        const unsupported =
          (record.claim_id || record.exchange_id) && (parcel.status === "pending" || parcel.status === "failed")
        const { error: _error, ...rest } = parcel
        const created = f.created_at ? { created_at: new Date(f.created_at).toISOString() } : {}
        return [
          unsupported
            ? { return_id: record.id, ...rest, status: "not_supported" as const, canceled: Boolean(f.canceled_at), ...created }
            : { return_id: record.id, ...parcel, canceled: Boolean(f.canceled_at), ...created },
        ]
      })
  )
  res.json({ returns })
}
