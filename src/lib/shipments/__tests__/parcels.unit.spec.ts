import { evenSplitKg, MAX_PARCELS, parcelVolumeM3 } from "../parcels"
import { parcelsSchema } from "../parcels-schema"

const box = (weight_kg = 1.2) => ({ weight_kg, length_cm: 30, width_cm: 20, height_cm: 15 })

describe("parcelVolumeM3", () => {
  it("adds up the boxes in cubic metres", () => {
    expect(parcelVolumeM3([box(), box()])).toBe(0.018)
  })

  it("never goes below 0.001", () => {
    expect(parcelVolumeM3([{ weight_kg: 1, length_cm: 1, width_cm: 1, height_cm: 1 }])).toBe(0.001)
  })
})

describe("evenSplitKg", () => {
  it("splits to grams, the last parcel taking the remainder", () => {
    expect(evenSplitKg(1, 3)).toEqual([0.333, 0.333, 0.334])
    expect(evenSplitKg(2.4, 2)).toEqual([1.2, 1.2])
  })
})

describe("parcelsSchema", () => {
  it("allows 2 to 10 parcels", () => {
    expect(MAX_PARCELS).toBe(10)
    expect(parcelsSchema.safeParse([box(), box()]).success).toBe(true)
    expect(parcelsSchema.safeParse([box()]).success).toBe(false)
    expect(parcelsSchema.safeParse(Array.from({ length: MAX_PARCELS + 1 }, () => box())).success).toBe(false)
  })

  it("refuses zero or missing sizes", () => {
    expect(parcelsSchema.safeParse([box(0), box()]).success).toBe(false)
    expect(parcelsSchema.safeParse([{ ...box(), height_cm: undefined }, box()]).success).toBe(false)
  })
})
