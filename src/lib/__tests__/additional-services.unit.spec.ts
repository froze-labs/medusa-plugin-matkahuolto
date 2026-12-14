import {
  ADDITIONAL_SERVICES,
  combineServices,
  savedServices,
  selectedServices,
  serviceLabel,
} from "../additional-services"

describe("ADDITIONAL_SERVICES", () => {
  it("offers the services that suit pickup-point parcels, in a fixed order", () => {
    expect(ADDITIONAL_SERVICES.map((s) => s.code)).toEqual(["EK", "SP1", "IR18", "IR20"])
  })
})

describe("selectedServices", () => {
  it("reads a setting's ticked services in catalogue order", () => {
    expect(selectedServices({ IR18: true, EK: true, SP1: false })).toEqual(["EK", "IR18"])
  })

  it("ignores unknown codes and non-true values", () => {
    expect(selectedServices({ XX: true, EK: "yes", VA: true })).toEqual([])
    for (const value of [undefined, null, [], "EK", 1]) {
      expect(selectedServices(value)).toEqual([])
    }
  })
})

describe("combineServices", () => {
  it("joins the lists once each, in catalogue order", () => {
    expect(combineServices(["IR18"], ["SP1", "EK"], ["EK"])).toEqual(["EK", "SP1", "IR18"])
  })

  it("keeps only the stricter age check when both are needed", () => {
    expect(combineServices(["EK"], ["IR18", "EK"], ["IR20"])).toEqual(["EK", "IR20"])
  })
})

describe("savedServices", () => {
  it("reads the services saved on a shipping method, dropping unknown codes", () => {
    expect(savedServices({ matkahuolto_services: ["IR18", "XX"] })).toEqual(["IR18"])
    expect(savedServices({ matkahuolto_services: [] })).toEqual([])
  })

  it("is null when the services have not been worked out", () => {
    expect(savedServices({})).toBeNull()
    expect(savedServices(null)).toBeNull()
    expect(savedServices({ matkahuolto_services: "EK" })).toBeNull()
  })
})

describe("serviceLabel", () => {
  it("names known services and falls back to the code", () => {
    expect(serviceLabel("IR20")).toBe("Age verification (20+)")
    expect(serviceLabel("XX")).toBe("XX")
  })
})
