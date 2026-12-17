import { z } from "@medusajs/framework/zod"

/** A parcel the packer enters: its weight and box size. */
export type ParcelInput = { weight_kg: number; length_cm: number; width_cm: number; height_cm: number }

/** The most parcels one shipment can be booked in from the admin. */
export const MAX_PARCELS = 10

const positive = z.number().finite().positive()

export const parcelSchema = z.object({
  weight_kg: positive,
  length_cm: positive,
  width_cm: positive,
  height_cm: positive,
})

/** A multi-parcel shipment: 2 to {@link MAX_PARCELS} parcels. */
export const parcelsSchema = z.array(parcelSchema).min(2).max(MAX_PARCELS)

const round3 = (value: number) => Math.round(value * 1000) / 1000

/**
 * The shipment's volume for Matkahuolto, from the box sizes: cubic metres (the unit is inferred,
 * as Matkahuolto doesn't document it), to three decimals and at least 0.001.
 */
export function parcelVolumeM3(parcels: ParcelInput[]): number {
  const cm3 = parcels.reduce((sum, p) => sum + p.length_cm * p.width_cm * p.height_cm, 0)
  return Math.max(0.001, round3(cm3 / 1_000_000))
}

/** A total weight split evenly to the gram; the last parcel takes what rounding leaves over. */
export function evenSplitKg(totalKg: number, count: number): number[] {
  const each = Math.floor((totalKg / count) * 1000) / 1000
  const weights = Array.from({ length: count }, () => each)
  weights[count - 1] = round3(round3(totalKg) - each * (count - 1))
  return weights
}
