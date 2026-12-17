import {
  dangerousGoodsForm,
  dangerousGoodsFormProblems,
  dangerousGoodsFormState,
  dangerousGoodsSetting,
  EMPTY_DANGEROUS_GOODS_FORM,
  orderDangerousGoodsLines,
} from "../dangerous-goods"

const LQ = { type: "LQ", unCode: "1266", adrClass: "3", packingGroup: "II", description: "PERFUMERY PRODUCTS", weightPerUnitKg: 0.5 }

describe("dangerous-goods form", () => {
  it("round-trips a product's details", () => {
    const form = dangerousGoodsForm(LQ)
    expect(form).toMatchObject({ type: "LQ", unCode: "1266", packingGroup: "II", weightPerUnitKg: "0.5" })
    expect(dangerousGoodsSetting(form)).toEqual(LQ)
  })

  it("starts empty for a product that isn't dangerous goods", () => {
    expect(dangerousGoodsForm(undefined)).toEqual(EMPTY_DANGEROUS_GOODS_FORM)
    expect(dangerousGoodsSetting(EMPTY_DANGEROUS_GOODS_FORM)).toEqual({ type: "none" })
  })

  it("accepts a decimal comma in the weight and saves the additional classes", () => {
    const form = { ...dangerousGoodsForm(LQ), weightPerUnitKg: "0,25", additionalClass1: "6.1", technicalName: " ETHANOL " }
    expect(dangerousGoodsSetting(form)).toMatchObject({ weightPerUnitKg: 0.25, additionalClasses: ["6.1"], technicalName: "ETHANOL" })
  })

  it("lists what is missing", () => {
    expect(dangerousGoodsFormProblems({ ...dangerousGoodsForm(LQ), unCode: "12", weightPerUnitKg: "" })).toEqual([
      "UN number must be 4 digits",
      "Hazardous weight per unit must be more than 0 kg",
    ])
    expect(dangerousGoodsFormProblems({ ...EMPTY_DANGEROUS_GOODS_FORM, type: "VA" })).toEqual([
      "UN number must be 4 digits",
      "ADR class is required",
      "Description is required",
      "Hazardous weight per unit must be more than 0 kg",
    ])
    expect(dangerousGoodsFormProblems(EMPTY_DANGEROUS_GOODS_FORM)).toEqual([])
  })
})

describe("dangerousGoodsFormState", () => {
  it("says when the saved details are incomplete, so they can be fixed or cleared", () => {
    expect(dangerousGoodsFormState({ type: "LQ", adrClass: "3" })).toEqual({ form: EMPTY_DANGEROUS_GOODS_FORM, incomplete: true })
  })

  it("is complete for valid or missing details", () => {
    expect(dangerousGoodsFormState(LQ).incomplete).toBe(false)
    expect(dangerousGoodsFormState(undefined)).toEqual({ form: EMPTY_DANGEROUS_GOODS_FORM, incomplete: false })
  })
})

describe("orderDangerousGoodsLines", () => {
  it("shows the order's dangerous goods once each", () => {
    const order = {
      items: [{ product_id: "prod_1", product_title: "Hajuvesi" }, { product_id: "prod_2", product_title: "Spray" }],
      shipping_methods: [
        { data: { matkahuolto_dangerous_goods: { prod_1: LQ, prod_2: { type: "VA" } } } },
        { data: { matkahuolto_dangerous_goods: { prod_1: LQ } } },
      ],
    }
    expect(orderDangerousGoodsLines(order)).toEqual([
      "Limited quantity (LQ) – UN 1266 PERFUMERY PRODUCTS",
      "Incomplete details on Spray",
    ])
  })

  it("is empty without saved dangerous goods", () => {
    expect(orderDangerousGoodsLines({ shipping_methods: [{ data: {} }] })).toEqual([])
  })
})
