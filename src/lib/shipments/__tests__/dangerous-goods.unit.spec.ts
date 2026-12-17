import { hazardousEntries } from "../hazardous-materials"
import {
  DANGEROUS_GOODS_KEY,
  dangerousGoodsProblem,
  parseDangerousGoods,
  type DangerousGoods,
  type DangerousItem,
} from "../dangerous-goods"

const LQ: DangerousGoods = {
  type: "LQ",
  unCode: "1266",
  adrClass: "3",
  packingGroup: "II",
  description: "PERFUMERY PRODUCTS",
  weightPerUnitKg: 0.5,
}
const item = (productId: string, quantity: number, goods: DangerousGoods = LQ): DangerousItem => ({
  productId,
  title: `Product ${productId}`,
  quantity,
  goods,
})

describe("parseDangerousGoods", () => {
  it("uses the product metadata key matkahuolto_dangerous_goods", () => {
    expect(DANGEROUS_GOODS_KEY).toBe("matkahuolto_dangerous_goods")
  })

  it("reads valid details", () => {
    expect(parseDangerousGoods(LQ)).toEqual(LQ)
    expect(parseDangerousGoods({ ...LQ, type: "VA", technicalName: "x", additionalClasses: ["6.1"] })).toMatchObject({
      type: "VA",
      additionalClasses: ["6.1"],
    })
  })

  it("is null when the product isn't dangerous goods", () => {
    expect(parseDangerousGoods(undefined)).toBeNull()
    expect(parseDangerousGoods(null)).toBeNull()
    expect(parseDangerousGoods({ type: "none" })).toBeNull()
  })

  it("incomplete LQ is invalid", () => {
    expect(parseDangerousGoods({ type: "LQ", adrClass: "3" })).toBe("invalid")
    expect(parseDangerousGoods({ ...LQ, unCode: "126" })).toBe("invalid")
    expect(parseDangerousGoods({ ...LQ, description: " " })).toBe("invalid")
    expect(parseDangerousGoods({ ...LQ, weightPerUnitKg: 0 })).toBe("invalid")
    expect(parseDangerousGoods({ ...LQ, packingGroup: "IV" })).toBe("invalid")
    expect(parseDangerousGoods("LQ")).toBe("invalid")
  })
})

describe("hazardousEntries", () => {
  it("uses fulfilled quantity", () => {
    expect(hazardousEntries([item("p1", 1)])).toEqual([
      {
        unCode: "1266",
        adrClass: "3",
        adrPackageGroup: "II",
        adrDescription: "PERFUMERY PRODUCTS",
        adrWeight: 0.5,
        adrType: "LQ",
      },
    ])
  })

  it("adds up lines of the same product into one entry", () => {
    const entries = hazardousEntries([item("p1", 1), item("p1", 2)])
    expect(entries).toHaveLength(1)
    expect(entries[0].adrWeight).toBe(1.5)
  })

  it("leaves optional fields out rather than sending them empty", () => {
    const [entry] = hazardousEntries([item("p1", 1, { ...LQ, packingGroup: undefined })])
    expect(entry).not.toHaveProperty("adrPackageGroup")
    expect(entry).not.toHaveProperty("adrTechnicalName")
    expect(entry).not.toHaveProperty("adrAdditionalClass1")
  })

  it("sends the technical name and additional classes", () => {
    const [entry] = hazardousEntries([item("p1", 1, { ...LQ, technicalName: "ETHANOL", additionalClasses: ["6.1", "8"] })])
    expect(entry).toMatchObject({ adrTechnicalName: "ETHANOL", adrAdditionalClass1: "6.1", adrAdditionalClass2: "8" })
  })

  it("refuses more than 3 kinds in one parcel", () => {
    expect(() => hazardousEntries([item("p1", 1), item("p2", 1), item("p3", 1), item("p4", 1)])).toThrow(
      "This parcel has more than 3 kinds of dangerous goods; Matkahuolto accepts at most 3 per parcel. Fulfil them in separate shipments."
    )
  })
})

describe("dangerousGoodsProblem", () => {
  it("refuses dangerous goods abroad", () => {
    expect(dangerousGoodsProblem("international_home_parcel", [item("p1", 1)])).toBe(
      "Dangerous goods can't be sent abroad with this plugin, so this order can't be booked as Matkahuolto international home delivery."
    )
  })

  it("accepts LQ and VA on parcels in Finland", () => {
    expect(dangerousGoodsProblem("xxs_parcel", [item("p1", 1)])).toBeNull()
    expect(dangerousGoodsProblem("home_parcel", [item("p1", 1, { ...LQ, type: "VA" })])).toBeNull()
  })

  it("has nothing to say without dangerous items", () => {
    expect(dangerousGoodsProblem("international_home_parcel", [])).toBeNull()
  })
})
