import { matkahuoltoOptionsOfLocation, orderServices, withServices } from "../services"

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
  it("reads the services saved on the order's Matkahuolto shipping method", () => {
    const order = {
      shipping_methods: [
        { data: {} },
        { data: { pickup_point_id: "8149", matkahuolto_services: ["EK", "IR18"] } },
      ],
    }
    expect(orderServices(order)).toEqual(["EK", "IR18"])
  })

  it("is null when they haven't been worked out", () => {
    expect(orderServices({ shipping_methods: [{ data: { pickup_point_id: "8149" } }] })).toBeNull()
    expect(orderServices({})).toBeNull()
  })
})
