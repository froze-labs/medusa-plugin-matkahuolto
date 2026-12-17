import { MedusaError } from "@medusajs/framework/utils"
import { PickupPointsUnavailableError } from "../../../lib/pickup-points/client"
import type { PickupPoint } from "../../../lib/pickup-points/types"
import MatkahuoltoFulfillmentProviderService from "../service"

describe("MatkahuoltoFulfillmentProviderService", () => {
  const service = new MatkahuoltoFulfillmentProviderService(
    {},
    { clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" }
  )

  it("validates options before Medusa registers the provider", () => {
    expect(() => MatkahuoltoFulfillmentProviderService.validateOptions({})).toThrow(
      /Matkahuolto plugin: invalid options/
    )
  })

  it("refuses to start with invalid options", () => {
    expect(() => new MatkahuoltoFulfillmentProviderService({}, {} as any)).toThrow(
      /Matkahuolto plugin: invalid options/
    )
  })

  it("has the identifier matkahuolto", () => {
    expect(MatkahuoltoFulfillmentProviderService.identifier).toBe("matkahuolto")
  })

  it("offers every outgoing product and the return parcel", async () => {
    await expect(service.getFulfillmentOptions()).resolves.toEqual([
      { id: "pickup_point_parcel", name: "Matkahuolto pickup-point parcel" },
      { id: "home_parcel", name: "Matkahuolto home delivery" },
      { id: "business_parcel", name: "Matkahuolto business parcel" },
      { id: "xxs_parcel", name: "Matkahuolto XXS parcel" },
      { id: "xxs_letterbox", name: "Matkahuolto XXS letterbox parcel" },
      { id: "international_pickup_point_parcel", name: "Matkahuolto international pickup-point parcel" },
      { id: "international_business_parcel", name: "Matkahuolto international business parcel" },
      { id: "international_home_parcel", name: "Matkahuolto international home delivery" },
      { id: "return_parcel", name: "Matkahuolto return parcel", is_return: true },
    ])
  })

  it("accepts only its own shipping option data", async () => {
    await expect(service.validateOption({ id: "pickup_point_parcel" })).resolves.toBe(true)
    await expect(service.validateOption({ id: "return_parcel" })).resolves.toBe(true)
    await expect(service.validateOption({ id: "home_parcel" })).resolves.toBe(true)
    await expect(service.validateOption({ id: "business_parcel" })).resolves.toBe(true)
    await expect(service.validateOption({ id: "home_delivery" })).resolves.toBe(false)
    await expect(service.validateOption({})).resolves.toBe(false)
  })

  describe("validateFulfillmentData", () => {
    const point: PickupPoint = {
      id: "9001",
      name: "TESTIPISTE",
      type: "parcel_point",
      address: { street: "KOEKATU 1", postal_code: "00990", city: "ESIMERKKILÄ", country_code: "FI" },
      coordinates: null,
      distance_km: null,
      opening_hours: [{ day: "monday", opens: "09:00", closes: "17:00" }],
    }

    function withClient(getById: jest.Mock) {
      const provider = new MatkahuoltoFulfillmentProviderService(
        {},
        { clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" }
      )
      ;(provider as any).pickupPoints_ = { getById }
      return provider
    }

    it("checks the pickup point for an XXS parcel and saves the product", async () => {
      const getById = jest.fn().mockResolvedValue(point)
      const data = await withClient(getById).validateFulfillmentData({ id: "xxs_parcel" }, { pickup_point_id: "9001" }, {} as any)
      expect(getById).toHaveBeenCalledWith("9001")
      expect(data).toEqual({ pickup_point_id: "9001", pickup_point: point, matkahuolto_product: "xxs_parcel" })
    })

    it("saves only the product for a letterbox parcel", async () => {
      const getById = jest.fn()
      const data = await withClient(getById).validateFulfillmentData({ id: "xxs_letterbox" }, { pickup_point_id: "7" }, {} as any)
      expect(data).toEqual({ matkahuolto_product: "xxs_letterbox" })
      expect(getById).not.toHaveBeenCalled()
    })

    it("stores only the chosen pickup point, as Matkahuolto describes it", async () => {
      const getById = jest.fn().mockResolvedValue(point)
      const provider = withClient(getById)

      const data = await provider.validateFulfillmentData(
        { id: "pickup_point_parcel" },
        { pickup_point_id: " 9001 ", booked_with_matkahuolto: true, note: "dropped" },
        {} as any
      )

      expect(getById).toHaveBeenCalledWith("9001")
      expect(data).toEqual({ pickup_point_id: "9001", pickup_point: point, matkahuolto_product: "pickup_point_parcel" })
    })

    it.each(["home_parcel", "business_parcel"])(
      "stores only the product for %s, ignoring a pickup point the storefront sends",
      async (product) => {
        const getById = jest.fn()
        const provider = withClient(getById)
        const data = await provider.validateFulfillmentData({ id: product }, { pickup_point_id: "7", note: "dropped" }, {} as any)
        expect(data).toEqual({ matkahuolto_product: product })
        expect(getById).not.toHaveBeenCalled()
      }
    )

    it.each([[{}], [{ pickup_point_id: "" }], [{ pickup_point_id: 9001 }]])(
      "requires a pickup point id (%j)",
      async (data) => {
        const provider = withClient(jest.fn())
        await expect(provider.validateFulfillmentData({}, data, {} as any)).rejects.toMatchObject({
          type: MedusaError.Types.INVALID_DATA,
          message: expect.stringContaining("pickup_point_id"),
        })
      }
    )

    it("rejects an unknown pickup point", async () => {
      const provider = withClient(jest.fn().mockResolvedValue(null))
      await expect(
        provider.validateFulfillmentData({}, { pickup_point_id: "404" }, {} as any)
      ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
    })

    it("refuses with a neutral message when Matkahuolto is unavailable", async () => {
      const provider = withClient(jest.fn().mockRejectedValue(new PickupPointsUnavailableError()))
      await expect(
        provider.validateFulfillmentData({}, { pickup_point_id: "9001" }, {} as any)
      ).rejects.toMatchObject({
        type: MedusaError.Types.UNEXPECTED_STATE,
        message: "The pickup point can't be checked right now. Please try again later.",
      })
    })
  })

  it("does not calculate prices", async () => {
    await expect(service.canCalculate({} as any)).resolves.toBe(false)
  })

  it("records fulfillments without booking them with Matkahuolto", async () => {
    const data = { pickup_point_id: "9001" }
    await expect(service.createFulfillment(data, [], undefined, {})).resolves.toEqual({
      data: { pickup_point_id: "9001", booked_with_matkahuolto: false },
      labels: [],
    })
  })

  it("cancels recorded fulfillments without contacting Matkahuolto", async () => {
    await expect(service.cancelFulfillment({})).resolves.toEqual({})
  })

  describe("with booking set up", () => {
    const options = {
      clientId: "fake-client-id",
      clientSecret: "fake-client-secret",
      environment: "test",
      booking: {
        customerNumber: "1234567",
        sender: { name: "Testikauppa Oy", streetAddress: "Testikatu 1", postalCode: "00990", city: "Esimerkkilä" },
        weightUnit: "g",
      },
    } as const
    const order = {
      id: "order_1",
      display_id: 1001,
      email: "teppo@example.com",
      items: [{ id: "item_1", title: "Paita", product_title: "Testipaita", variant: { weight: 750 } }],
    }
    const fulfillment = {
      delivery_address: {
        first_name: "Teppo",
        last_name: "Testaaja",
        address_1: "Koekatu 2",
        postal_code: "00990",
        city: "Esimerkkilä",
        country_code: "fi",
        phone: "0401111111",
      },
    }
    const items = [{ line_item_id: "item_1", quantity: 2 }]
    // Set by the refresh the plugin runs right before creating a fulfillment.
    const CHECKED = new Date().toISOString()
    const data = { pickup_point_id: "8149", pickup_point: { id: "8149" }, matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] }

    function withShipments(shipments: { book?: jest.Mock; cancel?: jest.Mock }) {
      const provider = new MatkahuoltoFulfillmentProviderService({}, options as any)
      ;(provider as any).shipments_ = shipments
      return provider
    }

    it("books a pickup-point parcel and returns its shipment number and label", async () => {
      const book = jest.fn().mockResolvedValue({
        shipmentNumber: "MH000000001FI",
        parcelNumbers: ["MH000000001FI"],
        label: { fileName: "MH000000001FI.pdf", base64: "JVBERi0xLjQK" },
      })

      const result = await withShipments({ book }).createFulfillment(data, items, order as any, fulfillment as any)

      const [request] = book.mock.calls[0]
      expect(request.shipments[0]).toMatchObject({
        productCode: "80",
        shipmentWeight: 1.5,
        parties: {
          sender: { customerNumber: "1234567", reference: "1001" },
          receiver: {
            name: "Teppo Testaaja",
            phoneNumber: "0401111111",
            email: "teppo@example.com",
            address: { streetAddress: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
          },
          destinationServicePoint: { servicePointCode: "8149" },
        },
      })
      expect(result).toEqual({
        data: {
          ...data,
          booked_with_matkahuolto: true,
          matkahuolto: {
            shipment_number: "MH000000001FI",
            parcel_numbers: ["MH000000001FI"],
            additional_services: [],
            product: "pickup_point_parcel",
            parcel_count: 1,
          },
          matkahuolto_label_pdf: { file_name: "MH000000001FI.pdf", base64: "JVBERi0xLjQK" },
        },
        labels: [{ tracking_number: "MH000000001FI", tracking_url: "", label_url: "" }],
      })
    })

    it("uses the customer's email when the order has none", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH1", parcelNumbers: [], label: null })
      const { email: _email, ...withoutEmail } = order
      await withShipments({ book }).createFulfillment(
        data,
        items,
        { ...withoutEmail, customer: { email: "customer@example.com" } } as any,
        fulfillment as any
      )
      expect(book.mock.calls[0][0].shipments[0].parties.receiver.email).toBe("customer@example.com")
    })

    it("refuses a pickup-point parcel without a pickup point before contacting Matkahuolto", async () => {
      const book = jest.fn()
      await expect(
        withShipments({ book }).createFulfillment(
          { matkahuolto_product: "pickup_point_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] },
          items,
          order as any,
          fulfillment as any
        )
      ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA, message: expect.stringContaining("pickup point") })
      expect(book).not.toHaveBeenCalled()
    })

    it("refuses a shipping method that doesn't say which parcel to book", async () => {
      const book = jest.fn()
      await expect(
        withShipments({ book }).createFulfillment({ matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] }, items, order as any, fulfillment as any)
      ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA, message: expect.stringContaining("Work out services") })
      expect(book).not.toHaveBeenCalled()
    })

    it("books home delivery to the shipping address, without extended storage", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH2", parcelNumbers: ["MH2"], label: null })
      const result = await withShipments({ book }).createFulfillment(
        { matkahuolto_product: "home_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: ["EK", "SP1"] },
        items,
        order as any,
        fulfillment as any
      )
      const [shipment] = book.mock.calls[0][0].shipments
      expect(shipment.productCode).toBe("34")
      expect(shipment.parties).not.toHaveProperty("destinationServicePoint")
      expect(shipment.additionalServices).toEqual([{ additionalServiceCode: "EK" }])
      expect(result.data).toMatchObject({ matkahuolto: { product: "home_parcel", additional_services: ["EK"] } })
    })

    const abroad = (country_code: string) => ({ delivery_address: { ...fulfillment.delivery_address, country_code } })
    const refusal = async (methodData: Record<string, unknown>, f: unknown = fulfillment, o: unknown = order) => {
      const book = jest.fn()
      const error = await withShipments({ book })
        .createFulfillment({ matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [], ...methodData }, items, o as any, f as any)
        .catch((e) => e)
      expect(book).not.toHaveBeenCalled()
      expect(error).toBeInstanceOf(MedusaError)
      return error.message
    }

    it("books an international home delivery to Sweden without services", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "70722153007905774", parcelNumbers: [], label: null })
      await withShipments({ book }).createFulfillment(
        { matkahuolto_product: "international_home_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: ["EK"] },
        items,
        order as any,
        abroad("se") as any
      )
      const [shipment] = book.mock.calls[0][0].shipments
      expect(shipment.productCode).toBe("97")
      expect(shipment.parties.receiver.address.country).toBe("SE")
      expect(shipment).not.toHaveProperty("additionalServices")
    })

    it("refuses a domestic parcel to an address abroad", async () => {
      await expect(refusal({ matkahuolto_product: "home_parcel" }, abroad("se"))).resolves.toBe(
        "Matkahuolto home delivery only goes to addresses in Finland, and this order ships to SE"
      )
    })

    it("refuses an international parcel to Finland", async () => {
      await expect(refusal({ matkahuolto_product: "international_home_parcel" })).resolves.toBe(
        "Matkahuolto international home delivery goes abroad: choose a domestic Matkahuolto option for an address in Finland"
      )
    })

    it("refuses a pickup point in another country than the address", async () => {
      const methodData = {
        matkahuolto_product: "international_pickup_point_parcel",
        pickup_point_id: "67044",
        pickup_point: { id: "67044", address: { country_code: "EE" } },
      }
      await expect(refusal(methodData, abroad("lv"))).resolves.toBe("The pickup point is in EE, but the order ships to LV")
    })

    it("books a pickup point whose country isn't stored", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH5", parcelNumbers: ["MH5"], label: null })
      await withShipments({ book }).createFulfillment(
        { ...data, matkahuolto_product: "xxs_parcel" },
        items,
        order as any,
        fulfillment as any
      )
      expect(book.mock.calls[0][0].shipments[0].productCode).toBe("84")
    })

    it("books a letterbox parcel of exactly 1 kg", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH6", parcelNumbers: ["MH6"], label: null })
      const light = { ...order, items: [{ ...order.items[0], variant: { weight: 500 } }] }
      await withShipments({ book }).createFulfillment(
        { matkahuolto_product: "xxs_letterbox", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] },
        items,
        light as any,
        fulfillment as any
      )
      expect(book.mock.calls[0][0].shipments[0]).toMatchObject({ productCode: "37", shipmentWeight: 1 })
    })

    it("refuses a letterbox parcel over 1 kg", async () => {
      await expect(refusal({ matkahuolto_product: "xxs_letterbox" })).resolves.toBe(
        "The parcel weighs 1.5 kg, over the 1 kg limit of a Matkahuolto XXS letterbox parcel"
      )
    })

    it("refuses age verification on an international parcel", async () => {
      for (const code of ["IR18", "IR20"]) {
        await expect(
          refusal({ matkahuolto_product: "international_home_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [code] }, abroad("se"))
        ).resolves.toBe(
          "Age verification isn't available for parcels sent abroad, so this order can't be booked as Matkahuolto international home delivery"
        )
      }
    })

    it("books a business parcel to the address's company", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH3", parcelNumbers: ["MH3"], label: null })
      await withShipments({ book }).createFulfillment(
        { matkahuolto_product: "business_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] },
        items,
        order as any,
        { delivery_address: { ...fulfillment.delivery_address, company: "Testiyritys Oy" } } as any
      )
      const [shipment] = book.mock.calls[0][0].shipments
      expect(shipment.productCode).toBe("30")
      expect(shipment.parties.receiver.name).toBe("Testiyritys Oy")
    })

    it.each([
      ["address_1", "street address"],
      ["postal_code", "postal code"],
      ["city", "city"],
    ])("refuses home delivery to an address without %s", async (field, words) => {
      const book = jest.fn()
      const address = { ...fulfillment.delivery_address, [field]: " " }
      await expect(
        withShipments({ book }).createFulfillment(
          { matkahuolto_product: "home_parcel", matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: [] },
          items,
          order as any,
          { delivery_address: address } as any
        )
      ).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA, message: expect.stringContaining(words) })
      expect(book).not.toHaveBeenCalled()
    })

    it("books the additional services saved on the order", async () => {
      const book = jest.fn().mockResolvedValue({ shipmentNumber: "MH1", parcelNumbers: ["MH1"], label: null })
      const result = await withShipments({ book }).createFulfillment(
        { ...data, matkahuolto_dangerous_goods: {}, matkahuolto_dangerous_goods_checked_at: CHECKED, matkahuolto_services: ["IR20"] },
        items,
        order as any,
        fulfillment as any
      )
      expect(book.mock.calls[0][0].shipments[0].additionalServices).toEqual([{ additionalServiceCode: "IR20" }])
      expect(result.data).toMatchObject({ matkahuolto: { additional_services: ["IR20"] } })
    })

    it("refuses to book when services are not worked out", async () => {
      const book = jest.fn()
      const { matkahuolto_services: _services, ...unworked } = data
      await expect(
        withShipments({ book }).createFulfillment(unworked, items, order as any, fulfillment as any)
      ).rejects.toMatchObject({
        type: MedusaError.Types.INVALID_DATA,
        message: expect.stringContaining("Work out services"),
      })
      expect(book).not.toHaveBeenCalled()
    })

    it("refuses products without a weight before contacting Matkahuolto", async () => {
      const book = jest.fn()
      const unweighed = { ...order, items: [{ ...order.items[0], variant: { weight: null } }] }
      await expect(
        withShipments({ book }).createFulfillment(data, items, unweighed as any, fulfillment as any)
      ).rejects.toThrow(/Testipaita/)
      expect(book).not.toHaveBeenCalled()
    })

    describe("several parcels and dangerous goods", () => {
      const LQ = { type: "LQ", unCode: "1266", adrClass: "3", description: "PERFUMERY PRODUCTS", weightPerUnitKg: 0.5 }
      const dgOrder = {
        ...order,
        items: [
          { id: "item_1", product_title: "Testipaita", variant: { weight: 750, product: { id: "prod_1" } } },
          { id: "item_2", product_title: "Hajuvesi", variant: { weight: 200, product: { id: "prod_2" } } },
        ],
      }
      const box = { weight_kg: 1.2, length_cm: 30, width_cm: 20, height_cm: 15 }
      const booked = { shipmentNumber: "MH9", parcelNumbers: ["MH9"], label: null }
      const book = () => jest.fn().mockResolvedValue(booked)
      const fail = async (promise: Promise<unknown>) => {
        const error = (await promise.then(() => undefined, (e: unknown) => e)) as MedusaError
        expect(error).toBeInstanceOf(MedusaError)
        return error.message as string
      }

      it("books the parcels the packer entered, with their volume", async () => {
        const b = book()
        const result = await withShipments({ book: b }).createFulfillment(data, items, dgOrder as any, fulfillment as any, {
          matkahuolto_parcels: [box, box, box],
        })
        expect(b.mock.calls[0][0].shipments[0]).toMatchObject({
          parcelCount: 3,
          shipmentWeight: 3.6,
          shipmentVolume: 0.027,
          parcels: [{ weight: 1.2 }, { weight: 1.2 }, { weight: 1.2 }],
        })
        expect(result.data).toMatchObject({ matkahuolto: { parcel_count: 3 } })
      })

      it("refuses parcels that aren't valid", async () => {
        const b = book()
        const message = await fail(
          withShipments({ book: b }).createFulfillment(data, items, dgOrder as any, fulfillment as any, {
            matkahuolto_parcels: [box],
          })
        )
        expect(message).toContain("The parcels sent with this fulfillment aren't valid")
        expect(b).not.toHaveBeenCalled()
      })

      it("refuses several parcels for an XXS parcel", async () => {
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(
            { ...data, matkahuolto_product: "xxs_parcel" },
            items,
            dgOrder as any,
            fulfillment as any,
            { matkahuolto_parcels: [box, box] }
          )
        )
        expect(message).toBe("Matkahuolto XXS parcel is always one parcel, so it can't be sent in several parcels")
      })

      it("refuses details saved when the order was placed, not refreshed before booking", async () => {
        const { matkahuolto_dangerous_goods_checked_at: _at, ...placed } = data
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(placed, items, dgOrder as any, fulfillment as any)
        )
        expect(message).toContain("couldn't check this order for dangerous goods")
      })

      it("refuses details refreshed too long ago", async () => {
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(
            { ...data, matkahuolto_dangerous_goods_checked_at: new Date(Date.now() - 16 * 60_000).toISOString() },
            items,
            dgOrder as any,
            fulfillment as any
          )
        )
        expect(message).toContain("couldn't check this order for dangerous goods")
      })

      it("refuses an order whose dangerous goods weren't checked", async () => {
        const { matkahuolto_dangerous_goods: _dg, ...unchecked } = data
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(unchecked, items, dgOrder as any, fulfillment as any)
        )
        expect(message).toBe(
          "Matkahuolto couldn't check this order for dangerous goods. Create the fulfillment from the order page in the admin."
        )
      })

      it("books limited quantities with the LQ service and the hazard details", async () => {
        const b = book()
        const result = await withShipments({ book: b }).createFulfillment(
          { ...data, matkahuolto_product: "xxs_parcel", matkahuolto_services: ["EK"], matkahuolto_dangerous_goods: { prod_2: LQ } },
          [{ line_item_id: "item_2", quantity: 3 }],
          dgOrder as any,
          fulfillment as any
        )
        const [shipment] = b.mock.calls[0][0].shipments
        expect(shipment.additionalServices).toEqual([{ additionalServiceCode: "EK" }, { additionalServiceCode: "LQ" }])
        expect(shipment.parcels).toEqual([
          {
            weight: 0.6,
            hazardousMaterials: [
              { unCode: "1266", adrClass: "3", adrDescription: "PERFUMERY PRODUCTS", adrWeight: 1.5, adrType: "LQ" },
            ],
          },
        ])
        expect(result.data).toMatchObject({ matkahuolto: { additional_services: ["EK", "LQ"], dangerous_goods: ["LQ"] } })
      })

      it("books the hazard details of a product deleted since the order, by the line's product id", async () => {
        const b = book()
        const gone = { ...dgOrder, items: [{ id: "item_2", product_id: "prod_2", product_title: "Hajuvesi", variant: { weight: 200 } }] }
        await withShipments({ book: b }).createFulfillment(
          { ...data, matkahuolto_dangerous_goods: { prod_2: LQ } },
          [{ line_item_id: "item_2", quantity: 1 }],
          gone as any,
          fulfillment as any
        )
        expect(b.mock.calls[0][0].shipments[0].parcels[0].hazardousMaterials).toHaveLength(1)
      })

      it("books nothing dangerous when the fulfilled items aren't", async () => {
        const b = book()
        await withShipments({ book: b }).createFulfillment(
          { ...data, matkahuolto_dangerous_goods: { prod_2: LQ } },
          items,
          dgOrder as any,
          fulfillment as any
        )
        const [shipment] = b.mock.calls[0][0].shipments
        expect(shipment).not.toHaveProperty("additionalServices")
        expect(shipment.parcels[0]).not.toHaveProperty("hazardousMaterials")
      })

      it("refuses dangerous goods in several parcels", async () => {
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(
            { ...data, matkahuolto_dangerous_goods: { prod_2: LQ } },
            [{ line_item_id: "item_2", quantity: 1 }],
            dgOrder as any,
            fulfillment as any,
            { matkahuolto_parcels: [box, box] }
          )
        )
        expect(message).toBe(
          "Dangerous goods can only be sent in a one-parcel shipment. Fulfil Hajuvesi on its own with Medusa's Create fulfillment."
        )
      })

      it("refuses dangerous goods abroad", async () => {
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(
            { matkahuolto_product: "international_home_parcel", matkahuolto_services: [], matkahuolto_dangerous_goods: { prod_2: LQ }, matkahuolto_dangerous_goods_checked_at: CHECKED },
            [{ line_item_id: "item_2", quantity: 1 }],
            dgOrder as any,
            { delivery_address: { ...fulfillment.delivery_address, country_code: "se" } } as any
          )
        )
        expect(message).toContain("Dangerous goods can't be sent abroad")
      })

      it("refuses a product with invalid dangerous-goods details", async () => {
        const message = await fail(
          withShipments({ book: book() }).createFulfillment(
            { ...data, matkahuolto_dangerous_goods: { prod_2: { type: "LQ" } } },
            [{ line_item_id: "item_2", quantity: 1 }],
            dgOrder as any,
            fulfillment as any
          )
        )
        expect(message).toBe(
          "Hajuvesi has incomplete Matkahuolto dangerous-goods details. Fix them on the product page and try again."
        )
      })
    })

    it("cancels the booked shipment with Matkahuolto", async () => {
      const cancel = jest.fn().mockResolvedValue(undefined)
      await expect(
        withShipments({ cancel }).cancelFulfillment({ matkahuolto: { shipment_number: "MH000000001FI" } })
      ).resolves.toEqual({})
      expect(cancel).toHaveBeenCalledWith("MH000000001FI")
    })

    it("keeps the fulfillment when Matkahuolto does not cancel", async () => {
      const cancel = jest.fn().mockRejectedValue(new MedusaError(MedusaError.Types.NOT_ALLOWED, "no"))
      await expect(
        withShipments({ cancel }).cancelFulfillment({ matkahuolto: { shipment_number: "MH1" } })
      ).rejects.toMatchObject({ type: MedusaError.Types.NOT_ALLOWED })
    })

    it("cancels fulfillments recorded before booking was set up without contacting Matkahuolto", async () => {
      const cancel = jest.fn()
      await expect(withShipments({ cancel }).cancelFulfillment({ booked_with_matkahuolto: false })).resolves.toEqual({})
      expect(cancel).not.toHaveBeenCalled()
    })
  })

  it("has no documents to offer", async () => {
    await expect(service.getFulfillmentDocuments({})).resolves.toEqual([])
    await expect(service.getShipmentDocuments({})).resolves.toEqual([])
    await expect(service.getReturnDocuments({})).resolves.toEqual([])
  })

  it("refuses retrieveDocuments until it is implemented", async () => {
    await expect(service.retrieveDocuments({}, "label")).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
      message: expect.stringContaining("not implemented"),
    })
  })

  describe("createReturnFulfillment", () => {
    const returnFulfillment = { id: "ful_1", shipping_option: { id: "so_r", data: { id: "return_parcel" } } }

    it("records a return without booking when booking is not set up", async () => {
      await expect(service.createReturnFulfillment(returnFulfillment)).resolves.toEqual({
        data: { booked_with_matkahuolto: false },
        labels: [],
      })
    })

    it("marks the return parcel to be booked once the return exists, when booking is set up", async () => {
      const provider = new MatkahuoltoFulfillmentProviderService({}, {
        clientId: "fake-client-id",
        clientSecret: "fake-client-secret",
        environment: "test",
        booking: {
          customerNumber: "1234567",
          sender: { name: "Testikauppa Oy", streetAddress: "Testikatu 1", postalCode: "00990", city: "Esimerkkilä" },
          weightUnit: "g",
        },
      } as any)
      await expect(provider.createReturnFulfillment(returnFulfillment)).resolves.toEqual({
        data: { matkahuolto_return: { status: "pending" } },
        labels: [],
      })
    })

    it("refuses a return that uses the pickup-point parcel option", async () => {
      await expect(
        service.createReturnFulfillment({ shipping_option: { data: { id: "pickup_point_parcel" } } })
      ).rejects.toMatchObject({
        type: MedusaError.Types.INVALID_DATA,
        message: expect.stringContaining("Matkahuolto return parcel"),
      })
    })
  })
})
