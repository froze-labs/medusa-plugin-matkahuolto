import { MedusaError } from "@medusajs/framework/utils"
import type { BookingOptions } from "../../options"
import { buildReturnRequest, buildShipmentRequest, shipmentWeightKg } from "../request"

// Made-up shop and customer.
const booking: BookingOptions = {
  customerNumber: "1234567",
  sender: {
    name: "Testikauppa Oy",
    streetAddress: "Testikatu 1",
    postalCode: "00990",
    city: "Esimerkkilä",
    country: "FI",
    phone: "0400000000",
    email: "shop@example.com",
  },
  weightUnit: "g",
  labelSize: "PDF_10x15",
}

describe("buildShipmentRequest", () => {
  const receiver = {
    name: "Teppo Testaaja",
    phone: "0401111111",
    email: "teppo@example.com",
    address: { street: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "fi" },
  }

  it("builds a pickup-point parcel paid by the sender, as Matkahuolto accepts it", () => {
    expect(
      buildShipmentRequest({ booking, product: "pickup_point_parcel", pickupPointId: "8149", receiver, reference: "1001", weightKg: 1.5, services: [] })
    ).toEqual({
      shipments: [
        {
          productCode: "80",
          payerCode: "SENDER",
          labelSize: "PDF_10x15",
          parcelCount: 1,
          shipmentWeight: 1.5,
          parcels: [{ weight: 1.5 }],
          parties: {
            sender: {
              customerNumber: "1234567",
              name: "Testikauppa Oy",
              phoneNumber: "0400000000",
              email: "shop@example.com",
              reference: "1001",
              address: { streetAddress: "Testikatu 1", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
            },
            receiver: {
              name: "Teppo Testaaja",
              phoneNumber: "0401111111",
              email: "teppo@example.com",
              address: { streetAddress: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
            },
            destinationServicePoint: { servicePointCode: "8149" },
          },
        },
      ],
    })
  })

  it("leaves out contact details nobody gave", () => {
    const request = buildShipmentRequest({
      booking: { ...booking, sender: { ...booking.sender, phone: undefined, email: undefined }, labelSize: "PDF_A5" },
      product: "pickup_point_parcel", pickupPointId: "8149",
      receiver: { name: "Teppo Testaaja", address: receiver.address },
      reference: "1001",
      weightKg: 0.25,
      services: [],
    })
    const [shipment] = request.shipments
    expect(shipment.labelSize).toBe("PDF_A5")
    expect(shipment.parties.sender).not.toHaveProperty("phoneNumber")
    expect(shipment.parties.sender).not.toHaveProperty("email")
    expect(shipment.parties.receiver).not.toHaveProperty("phoneNumber")
    expect(shipment.parties.receiver).not.toHaveProperty("email")
    expect(shipment).not.toHaveProperty("additionalServices")
  })

  it("adds the parcel's additional services", () => {
    const request = buildShipmentRequest({
      booking,
      product: "pickup_point_parcel", pickupPointId: "8149",
      receiver,
      reference: "1001",
      weightKg: 1.5,
      services: ["EK", "IR18"],
    })
    expect(request.shipments[0].additionalServices).toEqual([
      { additionalServiceCode: "EK" },
      { additionalServiceCode: "IR18" },
    ])
  })
})

describe("buildShipmentRequest for parcels to the receiver's address", () => {
  const receiver = {
    name: "Teppo Testaaja",
    phone: "0401111111",
    email: "teppo@example.com",
    address: { street: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "fi" },
  }
  const base = { booking, receiver, reference: "1001", weightKg: 1.5, services: [] as const }

  it("books home delivery as product 34, without a pickup point", () => {
    const [shipment] = buildShipmentRequest({ ...base, services: [], product: "home_parcel" }).shipments
    expect(shipment.productCode).toBe("34")
    expect(shipment.parties).not.toHaveProperty("destinationServicePoint")
    expect(shipment.parties.receiver).toEqual({
      name: "Teppo Testaaja",
      phoneNumber: "0401111111",
      email: "teppo@example.com",
      address: { streetAddress: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
    })
  })

  it("books a business parcel as product 30, to the company", () => {
    const [shipment] = buildShipmentRequest({
      ...base,
      services: [],
      product: "business_parcel",
      receiver: { ...receiver, company: "Testiyritys Oy" },
    }).shipments
    expect(shipment.productCode).toBe("30")
    expect(shipment.parties).not.toHaveProperty("destinationServicePoint")
    expect(shipment.parties.receiver.name).toBe("Testiyritys Oy")
  })

  it("books a business parcel to the person when the address has no company", () => {
    const [shipment] = buildShipmentRequest({
      ...base,
      services: [],
      product: "business_parcel",
      receiver: { ...receiver, company: " " },
    }).shipments
    expect(shipment.parties.receiver.name).toBe("Teppo Testaaja")
  })

  it("keeps the person as the receiver of home delivery even with a company", () => {
    const [shipment] = buildShipmentRequest({
      ...base,
      services: [],
      product: "home_parcel",
      receiver: { ...receiver, company: "Testiyritys Oy" },
    }).shipments
    expect(shipment.parties.receiver.name).toBe("Teppo Testaaja")
  })

  it("refuses a pickup-point parcel without a pickup point", () => {
    expect(() => buildShipmentRequest({ ...base, services: [], product: "pickup_point_parcel" })).toThrow(MedusaError)
  })
})

describe("buildShipmentRequest for XXS and international parcels", () => {
  const receiver = {
    name: "Teppo Testaaja",
    phone: "0401111111",
    email: "teppo@example.com",
    address: { street: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "fi" },
  }
  const build = (product: Parameters<typeof buildShipmentRequest>[0]["product"], extra: Record<string, unknown> = {}) =>
    buildShipmentRequest({ booking, product, receiver, reference: "1001", weightKg: 0.5, services: [], ...extra }).shipments[0]

  it("sends an XXS parcel to its pickup point", () => {
    const shipment = build("xxs_parcel", { pickupPointId: "7" })
    expect(shipment.productCode).toBe("84")
    expect(shipment.parties.destinationServicePoint).toEqual({ servicePointCode: "7" })
  })

  it("refuses an international pickup-point parcel without a pickup point", () => {
    expect(() => build("international_pickup_point_parcel")).toThrow("A pickup-point parcel needs a pickup point")
  })

  it("sends an international business parcel to the company, without a pickup point", () => {
    const shipment = build("international_business_parcel", {
      pickupPointId: "7",
      receiver: { ...receiver, company: "Esimerkki Oy", address: { ...receiver.address, country: "lv" } },
    })
    expect(shipment.productCode).toBe("96")
    expect(shipment.parties.receiver.name).toBe("Esimerkki Oy")
    expect(shipment.parties.receiver.address.country).toBe("LV")
    expect(shipment.parties.destinationServicePoint).toBeUndefined()
  })

  it("sends a letterbox parcel to the address", () => {
    const shipment = build("xxs_letterbox", { pickupPointId: "7" })
    expect(shipment.productCode).toBe("37")
    expect(shipment.parties.destinationServicePoint).toBeUndefined()
  })
})

describe("buildReturnRequest", () => {
  const customer = {
    name: "Teppo Testaaja",
    phone: "0401111111",
    email: "teppo@example.com",
    address: { street: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "fi" },
  }
  const shop = { street: "Varastotie 5", postalCode: "00980", city: "Esimerkkilä", country: "fi" }

  it("books a return from abroad as an international return", () => {
    const fromEstonia = { ...customer, address: { ...customer.address, country: "ee" } }
    expect(buildReturnRequest({ booking, customer: fromEstonia, shop, reference: "1001", weightKg: 0.8 }).shipments[0].productCode).toBe("91")
  })

  it("books a return from Finland, or with no country, as a domestic return", () => {
    for (const country of ["fi", ""]) {
      const from = { ...customer, address: { ...customer.address, country } }
      expect(buildReturnRequest({ booking, customer: from, shop, reference: "1001", weightKg: 0.8 }).shipments[0].productCode).toBe("81")
    }
  })

  it("builds a return parcel from the customer to the shop, paid by the shop, with an activation code", () => {
    expect(buildReturnRequest({ booking, customer, shop, reference: "1001", weightKg: 0.8 })).toEqual({
      shipments: [
        {
          productCode: "81",
          payerCode: "RECEIVER",
          requestActivationCode: true,
          labelSize: "PDF_10x15",
          parcelCount: 1,
          shipmentWeight: 0.8,
          parcels: [{ weight: 0.8 }],
          parties: {
            sender: {
              name: "Teppo Testaaja",
              phoneNumber: "0401111111",
              email: "teppo@example.com",
              address: { streetAddress: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
            },
            receiver: {
              customerNumber: "1234567",
              name: "Testikauppa Oy",
              phoneNumber: "0400000000",
              email: "shop@example.com",
              reference: "1001",
              address: { streetAddress: "Varastotie 5", postalCode: "00980", city: "Esimerkkilä", country: "FI" },
            },
          },
        },
      ],
    })
  })
})

describe("shipmentWeightKg", () => {
  const order = {
    items: [
      { id: "item_1", title: "Paita", product_title: "Testipaita", variant: { weight: 250 } },
      { id: "item_2", title: "Muki", product_title: "Testimuki", variant: { weight: 400 } },
      {
        id: "item_3",
        title: "Lahjapakkaus",
        product_title: "Testipakkaus",
        variant: { weight: 1000, inventory_items: [{ required_quantity: 2, inventory: { id: "iitem_a" } }, { required_quantity: 1, inventory: { id: "iitem_b" } }] },
      },
      { id: "item_4", title: "Juliste", product_title: "Testijuliste", variant: { weight: null } },
      { id: "item_5", title: "Kortti", product_title: "Testikortti", variant: { weight: 0 } },
    ],
  }

  it("adds up variant weights times the quantity fulfilled, in kilograms", () => {
    const items = [
      { line_item_id: "item_1", quantity: 2 },
      { line_item_id: "item_2", quantity: 1 },
    ]
    expect(shipmentWeightKg(items, order, "g")).toBe(0.9)
    expect(shipmentWeightKg(items, order, "kg")).toBe(900)
  })

  it("counts an inventory kit once per line item, not once per inventory item", () => {
    // Medusa splits a kit into one fulfillment item per inventory item, with the quantity
    // multiplied by the inventory item's required quantity.
    const items = [
      { line_item_id: "item_3", inventory_item_id: "iitem_a", quantity: 6 },
      { line_item_id: "item_3", inventory_item_id: "iitem_b", quantity: 3 },
    ]
    expect(shipmentWeightKg(items, order, "g")).toBe(3)
  })

  it("reads quantities Medusa gives as big numbers", () => {
    const items = [{ line_item_id: "item_1", quantity: { numeric: 4 } as any }]
    expect(shipmentWeightKg(items, order, "g")).toBe(1)
  })

  it("refuses products without a weight and names them", () => {
    const items = [
      { line_item_id: "item_1", quantity: 1 },
      { line_item_id: "item_4", quantity: 1 },
      { line_item_id: "item_5", quantity: 1 },
    ]
    let error: MedusaError | undefined
    try {
      shipmentWeightKg(items, order, "g")
    } catch (e) {
      error = e as MedusaError
    }
    expect(error).toBeInstanceOf(MedusaError)
    expect(error?.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(error?.message).toContain("Testijuliste")
    expect(error?.message).toContain("Testikortti")
    expect(error?.message).not.toContain("Testipaita")
  })

  it("refuses items it can't find on the order", () => {
    expect(() => shipmentWeightKg([{ line_item_id: "item_9", quantity: 1 }], order, "g")).toThrow(
      /weight/
    )
  })
})

describe("buildShipmentRequest with several parcels and dangerous goods", () => {
  const receiver = {
    name: "Teppo Testaaja",
    address: { street: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
  }
  const base = { booking, product: "home_parcel" as const, receiver, reference: "1001", weightKg: 9, services: [] }
  const box = { weight_kg: 1.2, length_cm: 30, width_cm: 20, height_cm: 15 }
  const LQ_ENTRY = {
    unCode: "1266",
    adrClass: "3",
    adrDescription: "PERFUMERY PRODUCTS",
    adrWeight: 0.5,
    adrType: "LQ" as const,
  }

  it("books each parcel with its weight and the boxes' volume", () => {
    const [shipment] = buildShipmentRequest({ ...base, parcels: [box, box] }).shipments
    expect(shipment).toMatchObject({
      parcelCount: 2,
      shipmentWeight: 2.4,
      shipmentVolume: 0.018,
      parcels: [{ weight: 1.2 }, { weight: 1.2 }],
    })
  })

  it("sends no volume for one parcel", () => {
    const [shipment] = buildShipmentRequest(base).shipments
    expect(shipment).not.toHaveProperty("shipmentVolume")
    expect(shipment.parcels).toEqual([{ weight: 9 }])
  })

  it("puts the hazardous materials on the parcel and sends LQ with the other services", () => {
    const [shipment] = buildShipmentRequest({ ...base, services: ["EK", "LQ"], hazardousMaterials: [LQ_ENTRY] }).shipments
    expect(shipment.parcels).toEqual([{ weight: 9, hazardousMaterials: [LQ_ENTRY] }])
    expect(shipment.additionalServices).toEqual([{ additionalServiceCode: "EK" }, { additionalServiceCode: "LQ" }])
  })

  it("refuses hazardous materials on several parcels", () => {
    expect(() => buildShipmentRequest({ ...base, parcels: [box, box], hazardousMaterials: [LQ_ENTRY] })).toThrow(MedusaError)
  })
})
