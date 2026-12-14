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
              opening_hours: [
                { day: "monday", opens: "07:00", closes: "17:00" },
                { day: "saturday", opens: "09:00", closes: "14:00" },
              ],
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
        openingHours: [
          { day: "Mon", hours: "07:00–17:00" },
          { day: "Sat", hours: "09:00–14:00" },
        ],
      },
    ])
  })

  it("leaves out opening hours that are missing or malformed", () => {
    const [point] = pickupPointsFromOrder({
      shipping_methods: [
        {
          data: {
            pickup_point: {
              id: "1",
              opening_hours: [{ day: "funday", opens: "07:00", closes: "17:00" }, { day: "monday" }, "x"],
            },
          },
        },
      ],
    })
    expect(point.openingHours).toEqual([])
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
    expect(point.openingHours).toEqual([])
  })
})
