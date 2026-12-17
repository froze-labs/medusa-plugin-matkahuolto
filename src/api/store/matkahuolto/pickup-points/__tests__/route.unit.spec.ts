import { MedusaError } from "@medusajs/framework/utils"
import { PickupPointsUnavailableError } from "../../../../../lib/pickup-points/client"
import type { PickupPoint } from "../../../../../lib/pickup-points/types"
import { createGetPickupPointsHandler } from "../route"

const point: PickupPoint = {
  id: "9001",
  name: "TESTIPISTE",
  type: "parcel_point",
  address: { street: "KOEKATU 1", postal_code: "00990", city: "ESIMERKKILÄ", country_code: "FI" },
  coordinates: null,
  distance_km: 0,
  opening_hours: null,
}

function setup(options: { carts?: unknown[]; search?: jest.Mock } = {}) {
  const search = options.search ?? jest.fn().mockResolvedValue([point])
  const graph = jest.fn().mockResolvedValue({ data: options.carts ?? [] })
  const scope = { resolve: (key: string) => (key === "query" ? { graph } : undefined) }
  const handler = createGetPickupPointsHandler(() => ({ search }) as any)

  async function call(query: Record<string, string>) {
    const res = { statusCode: 200, body: undefined as unknown }
    const response = {
      status: jest.fn((code: number) => {
        res.statusCode = code
        return response
      }),
      json: jest.fn((body: unknown) => {
        res.body = body
        return response
      }),
    }
    await handler({ query, scope } as any, response as any)
    return res
  }

  return { call, search, graph }
}

describe("GET /store/matkahuolto/pickup-points", () => {
  it("searches by postal code with the default limit and returns pickup points", async () => {
    const { call, search } = setup()

    const res = await call({ postal_code: "00990" })

    expect(res).toEqual({ statusCode: 200, body: { pickup_points: [point] } })
    expect(search).toHaveBeenCalledWith({
      postalCode: "00990",
      streetAddress: undefined,
      city: undefined,
      countryCode: "FI",
      filter: "all",
      limit: 5,
    })
  })

  it("passes the address, country, type filter and limit", async () => {
    const { call, search } = setup()

    await call({
      street_address: "Koekatu 1",
      city: "Esimerkkilä",
      country_code: "fi",
      type: "no_outdoor_lockers",
      limit: "10",
    })

    expect(search).toHaveBeenCalledWith({
      postalCode: undefined,
      streetAddress: "Koekatu 1",
      city: "Esimerkkilä",
      countryCode: "FI",
      filter: "no_outdoor_lockers",
      limit: 10,
    })
  })

  it("asks for points that accept dangerous goods or limited quantities", async () => {
    const { call, search } = setup()

    await call({ postal_code: "00990", dangerous_goods: "true", limited_quantity: "true" })

    expect(search).toHaveBeenCalledWith(expect.objectContaining({ dangerousGoods: true, limitedQuantity: true }))
  })

  it("doesn't filter for dangerous goods when told false", async () => {
    const { call, search } = setup()

    await call({ postal_code: "00990", dangerous_goods: "false" })

    expect(search.mock.calls[0][0]).not.toHaveProperty("dangerousGoods")
  })

  it.each([
    [{}, "postal_code"],
    [{ postal_code: "00990", type: "boats" }, "type"],
    [{ postal_code: "00990", limit: "50" }, "limit"],
    [{ postal_code: "00990", country_code: "FIN" }, "country_code"],
    [{ postal_code: "00990", dangerous_goods: "yes" }, "dangerous_goods"],
    [{ postal_code: "00990", limited_quantity: "1" }, "limited_quantity"],
  ])("rejects invalid query %j", async (query, field) => {
    const { call } = setup()
    await expect(call(query as Record<string, string>)).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      message: expect.stringContaining(field),
    })
  })

  it("uses the cart's shipping address when given a cart id", async () => {
    const { call, search, graph } = setup({
      carts: [
        {
          id: "cart_1",
          shipping_address: {
            address_1: "Koekatu 1",
            postal_code: "00990",
            city: "Esimerkkilä",
            country_code: "fi",
          },
        },
      ],
    })

    await call({ cart_id: "cart_1", type: "lockers" })

    expect(graph).toHaveBeenCalledWith(
      expect.objectContaining({ entity: "cart", filters: { id: "cart_1" } })
    )
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({
        postalCode: "00990",
        streetAddress: "Koekatu 1",
        city: "Esimerkkilä",
        countryCode: "FI",
        filter: "lockers",
      })
    )
  })

  it("ignores the cart's address when the query gives an address", async () => {
    const { call, search, graph } = setup({
      carts: [{ id: "cart_1", shipping_address: { address_1: "Koekatu 1", postal_code: "00990", city: "Esimerkkilä" } }],
    })

    await call({ cart_id: "cart_1", postal_code: "00100" })

    expect(graph).not.toHaveBeenCalled()
    expect(search).toHaveBeenCalledWith(
      expect.objectContaining({ postalCode: "00100", streetAddress: undefined, city: undefined, countryCode: "FI" })
    )
  })

  it("returns 404 for an unknown cart", async () => {
    const { call } = setup({ carts: [] })
    await expect(call({ cart_id: "cart_x" })).rejects.toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
    })
  })

  it("rejects a cart without a postal code or city", async () => {
    const { call } = setup({ carts: [{ id: "cart_1", shipping_address: null }] })
    await expect(call({ cart_id: "cart_1" })).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
    })
  })

  it("answers 503 with a neutral message when Matkahuolto is unavailable", async () => {
    const { call } = setup({ search: jest.fn().mockRejectedValue(new PickupPointsUnavailableError()) })

    const res = await call({ postal_code: "00990" })

    expect(res.statusCode).toBe(503)
    expect(res.body).toEqual({ message: "Pickup points are unavailable right now. Please try again later." })
  })
})
