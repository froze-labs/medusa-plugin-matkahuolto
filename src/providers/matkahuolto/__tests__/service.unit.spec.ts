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

  it("offers a pickup-point parcel option", async () => {
    await expect(service.getFulfillmentOptions()).resolves.toEqual([
      { id: "pickup_point_parcel", name: "Matkahuolto pickup-point parcel" },
    ])
  })

  it("accepts only its own shipping option data", async () => {
    await expect(service.validateOption({ id: "pickup_point_parcel" })).resolves.toBe(true)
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

    it("stores only the chosen pickup point, as Matkahuolto describes it", async () => {
      const getById = jest.fn().mockResolvedValue(point)
      const provider = withClient(getById)

      const data = await provider.validateFulfillmentData(
        { id: "pickup_point_parcel" },
        { pickup_point_id: " 9001 ", booked_with_matkahuolto: true, note: "dropped" },
        {} as any
      )

      expect(getById).toHaveBeenCalledWith("9001")
      expect(data).toEqual({ pickup_point_id: "9001", pickup_point: point })
    })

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

  it("has no documents to offer", async () => {
    await expect(service.getFulfillmentDocuments({})).resolves.toEqual([])
    await expect(service.getShipmentDocuments({})).resolves.toEqual([])
    await expect(service.getReturnDocuments({})).resolves.toEqual([])
  })

  it.each(["createReturnFulfillment", "retrieveDocuments"] as const)(
    "refuses %s until it is implemented",
    async (method) => {
      await expect((service as any)[method]({}, "label")).rejects.toMatchObject({
        type: MedusaError.Types.NOT_ALLOWED,
        message: expect.stringContaining("not implemented"),
      })
    }
  )
})
