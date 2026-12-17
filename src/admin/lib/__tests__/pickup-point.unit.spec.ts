import {
  addressDeliveriesFromOrder,
  orderCardHeading,
  pickupPointsFromOrder,
  shipmentsFromOrder,
  showsOrderServices,
} from "../pickup-point"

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

describe("shipmentsFromOrder", () => {
  it("lists shipments booked with Matkahuolto, with or without a stored label", () => {
    const order = {
      fulfillments: [
        { id: "ful_1", data: { matkahuolto: { shipment_number: "MH1", label_file_id: "private-1.pdf", additional_services: ["EK", 3] } } },
        { id: "ful_2", canceled_at: "2026-12-14T10:00:00Z", data: { matkahuolto: { shipment_number: "MH2" } } },
        { id: "ful_3", data: { booked_with_matkahuolto: false } },
        { id: "ful_4", data: null },
      ],
    }
    expect(shipmentsFromOrder(order)).toEqual([
      { fulfillmentId: "ful_1", shipmentNumber: "MH1", hasLabel: true, canceled: false, services: ["EK"] },
      { fulfillmentId: "ful_2", shipmentNumber: "MH2", hasLabel: false, canceled: true, services: [] },
    ])
  })

  it("handles orders without fulfillments", () => {
    expect(shipmentsFromOrder({})).toEqual([])
    expect(shipmentsFromOrder({ fulfillments: null })).toEqual([])
  })
})

describe("addressDeliveriesFromOrder", () => {
  it("lists the order's home deliveries and business parcels", () => {
    expect(
      addressDeliveriesFromOrder({
        shipping_methods: [{ data: { matkahuolto_product: "home_parcel" } }, { data: { matkahuolto_product: "business_parcel" } }],
      })
    ).toEqual(["home_parcel", "business_parcel"])
  })

  it("is empty for a pickup-point order and for other shipping methods", () => {
    expect(addressDeliveriesFromOrder({ shipping_methods: [{ data: { pickup_point_id: "8149" } }, { data: {} }] })).toEqual([])
    expect(addressDeliveriesFromOrder({})).toEqual([])
  })
})

describe("showsOrderServices", () => {
  it("shows the order's services for a home delivery, so they can be worked out", () => {
    expect(showsOrderServices({ shipping_methods: [{ data: { matkahuolto_product: "home_parcel" } }] })).toBe(true)
  })

  it("shows the order's services for a business parcel", () => {
    expect(showsOrderServices({ shipping_methods: [{ data: { matkahuolto_product: "business_parcel" } }] })).toBe(true)
  })

  it("shows the order's services for a pickup-point parcel", () => {
    expect(showsOrderServices({ shipping_methods: [{ data: { pickup_point_id: "9001" } }] })).toBe(true)
  })

  it("hides them on an order with no Matkahuolto delivery", () => {
    expect(showsOrderServices({ shipping_methods: [{ data: {} }] })).toBe(false)
  })
})

describe("XXS and international parcels on the order card", () => {
  it("lists a letterbox parcel as an address delivery", () => {
    expect(addressDeliveriesFromOrder({ shipping_methods: [{ data: { matkahuolto_product: "xxs_letterbox" } }] })).toEqual([
      "xxs_letterbox",
    ])
  })

  it("heads the card with an XXS parcel's name", () => {
    expect(orderCardHeading({ shipping_methods: [{ data: { matkahuolto_product: "xxs_parcel", pickup_point_id: "7" } }] })).toBe(
      "Matkahuolto XXS parcel"
    )
  })

  it("keeps the pickup-point heading for a pickup-point parcel", () => {
    expect(orderCardHeading({ shipping_methods: [{ data: { pickup_point_id: "7" } }] })).toBe("Matkahuolto pickup point")
  })

  it("heads an order with no saved product as Matkahuolto shipments", () => {
    expect(orderCardHeading({ shipping_methods: [{ data: {} }] })).toBe("Matkahuolto shipments")
  })
})
