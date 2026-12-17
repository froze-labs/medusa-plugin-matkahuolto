import {
  matkahuoltoOptionsOfLocation,
  orderServices,
  servicesBlockingBooking,
  servicesForOption,
  servicesSetting,
  withServices,
} from "../services"

describe("servicesSetting", () => {
  it("sets every service to true or false, so saving replaces the whole setting", () => {
    expect(servicesSetting(["EK", "IR20"])).toEqual({ EK: true, SP1: false, IR18: false, IR20: true })
  })
})

describe("withServices", () => {
  it("keeps existing data and sets every service explicitly, as Medusa merges saved JSON", () => {
    expect(withServices({ id: "pickup_point_parcel" }, ["EK"])).toEqual({
      id: "pickup_point_parcel",
      matkahuolto_services: { EK: true, SP1: false, IR18: false, IR20: false },
    })
    expect(withServices(null, [])).toEqual({
      matkahuolto_services: { EK: false, SP1: false, IR18: false, IR20: false },
    })
  })
})

describe("matkahuoltoOptionsOfLocation", () => {
  it("lists the location's Matkahuolto shipping options across its zones", () => {
    const location = {
      fulfillment_sets: [
        {
          service_zones: [
            {
              shipping_options: [
                { id: "so_1", name: "Pickup point", provider_id: "matkahuolto_matkahuolto", data: { id: "pickup_point_parcel" } },
                { id: "so_2", name: "Standard", provider_id: "manual_manual", data: {} },
              ],
            },
            { shipping_options: [{ id: "so_3", name: "Pickup point (Lapland)", provider_id: "matkahuolto_mh", data: null }] },
          ],
        },
        { service_zones: null },
      ],
    }
    expect(matkahuoltoOptionsOfLocation(location)).toEqual([
      { id: "so_1", name: "Pickup point", data: { id: "pickup_point_parcel" } },
      { id: "so_3", name: "Pickup point (Lapland)", data: {} },
    ])
    expect(matkahuoltoOptionsOfLocation({})).toEqual([])
  })
})

describe("orderServices", () => {
  it("leaves out extended storage on a home delivery, as it isn't booked there", () => {
    const order = { shipping_methods: [{ data: { matkahuolto_product: "home_parcel", matkahuolto_services: ["SP1", "IR18"] } }] }
    expect(orderServices(order)).toEqual(["IR18"])
  })

  it("reads the services saved on the order's Matkahuolto shipping method", () => {
    const order = {
      shipping_methods: [
        { data: {} },
        { data: { pickup_point_id: "8149", matkahuolto_services: ["EK", "IR18"] } },
      ],
    }
    expect(orderServices(order)).toEqual(["EK", "IR18"])
  })

  it("joins the services of all Matkahuolto shipping methods, and is null if one has none", () => {
    const worked = { data: { pickup_point_id: "8149", matkahuolto_services: ["EK"] } }
    expect(orderServices({ shipping_methods: [worked, { data: { pickup_point_id: "4001", matkahuolto_services: ["SP1"] } }] })).toEqual(["EK", "SP1"])
    expect(orderServices({ shipping_methods: [worked, { data: { pickup_point_id: "4001" } }] })).toBeNull()
  })

  it("is null when they haven't been worked out", () => {
    expect(orderServices({ shipping_methods: [{ data: { pickup_point_id: "8149" } }] })).toBeNull()
    expect(orderServices({})).toBeNull()
  })
})

describe("orderServices with parcels to the shipping address", () => {
  it("counts a home-delivery method, which has no pickup point", () => {
    expect(
      orderServices({ shipping_methods: [{ data: { matkahuolto_product: "home_parcel", matkahuolto_services: ["EK"] } }] })
    ).toEqual(["EK"])
  })
})

describe("servicesForOption", () => {
  it("leaves extended storage out for home delivery and business parcels", () => {
    expect(servicesForOption({ id: "home_parcel" })).not.toContain("SP1")
    expect(servicesForOption({ id: "business_parcel" })).toEqual(["EK", "IR18", "IR20"])
  })

  it("offers no services for international options", () => {
    expect(servicesForOption({ id: "international_pickup_point_parcel" })).toEqual([])
  })

  it("offers XXS options all services but extended storage", () => {
    expect(servicesForOption({ id: "xxs_letterbox" })).toEqual(["EK", "IR18", "IR20"])
  })

  it("offers every service for pickup-point parcels", () => {
    expect(servicesForOption({ id: "pickup_point_parcel" })).toContain("SP1")
  })
})

describe("servicesBlockingBooking", () => {
  it("names the age checks saved on a parcel sent abroad, which stop it being booked", () => {
    const order = {
      shipping_methods: [{ data: { matkahuolto_product: "international_home_parcel", matkahuolto_services: ["EK", "IR18"] } }],
    }
    expect(servicesBlockingBooking(order)).toEqual(["IR18"])
  })

  it("is empty for a parcel in Finland with an age check", () => {
    const order = { shipping_methods: [{ data: { matkahuolto_product: "home_parcel", matkahuolto_services: ["IR20"] } }] }
    expect(servicesBlockingBooking(order)).toEqual([])
  })
})
