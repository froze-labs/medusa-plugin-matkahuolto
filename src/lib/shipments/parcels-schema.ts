import { z } from "@medusajs/framework/zod"
import { MAX_PARCELS } from "./parcels"

// Kept apart from parcels.ts, which the admin bundle imports: zod is for the server.
const positive = z.number().finite().positive()

export const parcelSchema = z.object({
  weight_kg: positive,
  length_cm: positive,
  width_cm: positive,
  height_cm: positive,
})

/** A multi-parcel shipment: 2 to {@link MAX_PARCELS} parcels. */
export const parcelsSchema = z.array(parcelSchema).min(2).max(MAX_PARCELS)
