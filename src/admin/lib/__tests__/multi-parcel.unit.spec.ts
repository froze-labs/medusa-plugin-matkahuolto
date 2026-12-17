import { defaultParcelWeights, multiParcelProblems } from "../multi-parcel"

const box = { weight_kg: 1.2, length_cm: 30, width_cm: 20, height_cm: 15 }

describe("defaultParcelWeights", () => {
  it("splits the chosen items' weight evenly", () => {
    expect(defaultParcelWeights([{ quantity: 2, weight_kg: 1.2 }], 2)).toEqual([1.2, 1.2])
  })

  it("leaves every weight blank when an item has no weight", () => {
    expect(defaultParcelWeights([{ quantity: 1, weight_kg: 1 }, { quantity: 1, weight_kg: null }], 2)).toEqual([null, null])
  })
})

describe("multiParcelProblems", () => {
  const shirt = { id: "a", title: "Testipaita", quantity: 1, dangerous: false }

  it("is empty for a complete request", () => {
    expect(multiParcelProblems({ items: [shirt], parcels: [box, box] })).toEqual([])
  })

  it("asks for at least one item", () => {
    expect(multiParcelProblems({ items: [], parcels: [box, box] })).toEqual(["Choose at least one item"])
  })

  it("asks for each parcel's weight and box size", () => {
    expect(multiParcelProblems({ items: [shirt], parcels: [{ ...box, weight_kg: 0 }, { ...box, height_cm: Number.NaN }] })).toEqual([
      "Parcel 1 needs a weight",
      "Parcel 2 needs its box size",
    ])
  })

  it("refuses dangerous goods", () => {
    expect(multiParcelProblems({ items: [{ ...shirt, title: "Hajuvesi", dangerous: true }], parcels: [box, box] })).toEqual([
      "Dangerous goods can only be sent in a one-parcel shipment. Fulfil Hajuvesi on its own with Medusa's Create fulfillment.",
    ])
  })

  it("asks for 2 to 10 parcels", () => {
    expect(multiParcelProblems({ items: [shirt], parcels: [box] })).toEqual(["Choose 2 to 10 parcels"])
  })
})
