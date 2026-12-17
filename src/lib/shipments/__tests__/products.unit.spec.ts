import { isOutgoingProduct, OUTGOING_PRODUCTS, servicesForProduct } from "../products"

describe("outgoing products", () => {
  it("maps each option to Matkahuolto's product code", () => {
    expect(OUTGOING_PRODUCTS.pickup_point_parcel.code).toBe("80")
    expect(OUTGOING_PRODUCTS.home_parcel).toEqual({ code: "34", name: "Matkahuolto home delivery" })
    expect(OUTGOING_PRODUCTS.business_parcel).toEqual({ code: "30", name: "Matkahuolto business parcel" })
  })

  it("knows only the outgoing options", () => {
    expect(isOutgoingProduct("home_parcel")).toBe(true)
    expect(isOutgoingProduct("return_parcel")).toBe(false)
    expect(isOutgoingProduct(undefined)).toBe(false)
  })

  it("sends extended storage only with pickup-point parcels", () => {
    expect(servicesForProduct("home_parcel", ["EK", "SP1", "IR18"])).toEqual(["EK", "IR18"])
    expect(servicesForProduct("business_parcel", ["SP1"])).toEqual([])
    expect(servicesForProduct("pickup_point_parcel", ["EK", "SP1"])).toEqual(["EK", "SP1"])
  })
})
