import { pickupPointsFromOrder } from "../pickup-point"

describe("pickupPointsFromOrder", () => {
  it("reads the pickup point stored on shipping methods", () => {
    const order = {
      shipping_methods: [
        { data: {} },
        {
          data: {
            pickup_point_id: "9001",
            pickup_point: {
              id: "9001",
              name: "TESTIPISTE",
              type: "parcel_locker",
              address: { street: "KOEKATU 1", postal_code: "00990", city: "ESIMERKKILÄ", country_code: "FI" },
            },
          },
        },
      ],
    }

    expect(pickupPointsFromOrder(order)).toEqual([
      {
        id: "9001",
        name: "TESTIPISTE",
        type: "Parcel locker",
        street: "KOEKATU 1",
        postalCode: "00990",
        city: "ESIMERKKILÄ",
      },
    ])
  })

  it("ignores orders without pickup points or with malformed data", () => {
    expect(pickupPointsFromOrder({})).toEqual([])
    expect(pickupPointsFromOrder({ shipping_methods: null })).toEqual([])
    expect(
      pickupPointsFromOrder({ shipping_methods: [{ data: null }, { data: { pickup_point: "9001" } }] })
    ).toEqual([])
  })

  it("falls back to a generic label for unknown types", () => {
    const [point] = pickupPointsFromOrder({
      shipping_methods: [{ data: { pickup_point: { id: "1", type: "spaceport" } } }],
    })
    expect(point.type).toBe("Pickup point")
    expect(point.street).toBe("")
  })
})
