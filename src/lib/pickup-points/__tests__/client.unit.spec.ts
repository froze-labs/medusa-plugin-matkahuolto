import { MedusaError } from "@medusajs/framework/utils"
import { MatkahuoltoRequestError, type ApiResponse } from "../../matkahuolto-api"
import { PickupPointClient, PickupPointsUnavailableError } from "../client"

// Shaped like Matkahuolto's v5 replies, with made-up places.
const office = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `TESTIPISTE ${id}`,
  address: { streetName: "Koekatu 1", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
  coordinates: { latitudeN: 60.1, longitudeE: 24.9 },
  types: { requestedType: "parcel-point" },
  additionalFeatures: ["drop-off"],
  distance: 0.6,
  ...extra,
})

const json = (body: unknown, status = 200): ApiResponse => ({ status, body: JSON.stringify(body) })

// Matkahuolto's reply for an unknown postal code: HTTP 500 and not valid JSON.
const unknownAddress = (text: string): ApiResponse => ({
  status: 500,
  body: `{\n  "error": {\n    "statusCode": 400,\n    "message": Error in noutopistehaku response: ${text},\n    "details": ""\n  }\n}`,
})

const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }

function client(replies: (ApiResponse | Error)[], extra: { cacheTtlMs?: number } = {}) {
  const get = jest.fn(async (_path: string, _query?: Record<string, unknown>) => {
    const next = replies.shift()
    if (next === undefined) throw new Error("unexpected request")
    if (next instanceof Error) throw next
    return next
  })
  return { get, client: new PickupPointClient({ api: { get }, logger: logger as any, ...extra }) }
}

beforeEach(() => jest.clearAllMocks())

describe("PickupPointClient.search", () => {
  it("searches nearby pickup points with opening hours and reads Matkahuolto's reply", async () => {
    const hours = [
      { day: "Monday", opening: "07:00", closing: "17:00" },
      { day: "Saturday", opening: "09:00", closing: "14:00" },
    ]
    const { get, client: c } = client([
      json([office("7", { openingHours: hours }), office("8", { types: { requestedType: "parcel-locker" } })]),
    ])

    const points = await c.search({ postalCode: "00990", streetAddress: "Koekatu 1", city: "Esimerkkilä", countryCode: "FI", limit: 5 })

    expect(get).toHaveBeenCalledWith("/nearby-pickup-points", {
      streetName: "Koekatu 1",
      postalCode: "00990",
      city: "Esimerkkilä",
      country: "FI",
      officeType: undefined,
      additionalFeatures: undefined,
      maxResults: 5,
      includeOpeningHours: true,
    })
    expect(points).toEqual([
      {
        id: "7",
        name: "TESTIPISTE 7",
        type: "parcel_point",
        address: { street: "Koekatu 1", postal_code: "00990", city: "Esimerkkilä", country_code: "FI" },
        coordinates: { latitude: 60.1, longitude: 24.9 },
        distance_km: 0.6,
        opening_hours: [
          { day: "monday", opens: "07:00", closes: "17:00" },
          { day: "saturday", opens: "09:00", closes: "14:00" },
        ],
      },
      expect.objectContaining({ id: "8", type: "parcel_locker", opening_hours: null }),
    ])
  })

  it("also reads the field names in Matkahuolto's published schema", async () => {
    const { client: c } = client([
      json([office("7", { id: 7, coordinates: { latitude: 61.5, longitude: 23.7 }, types: { requestedType: "kiosk" } })]),
    ])
    const [point] = await c.search({ postalCode: "00990" })
    expect(point).toMatchObject({ id: "7", type: "other", coordinates: { latitude: 61.5, longitude: 23.7 } })
  })

  it.each([
    ["all", undefined, undefined],
    ["lockers", "parcel-locker", undefined],
    ["no_lockers", "parcel-point", undefined],
    ["no_outdoor_lockers", undefined, ["outdoors-excluded"]],
  ] as const)("sends the %s filter to Matkahuolto", async (filter, officeType, additionalFeatures) => {
    const { get, client: c } = client([json([])])
    await c.search({ postalCode: "00990", filter })
    expect(get.mock.calls[0][1]).toMatchObject({ officeType, additionalFeatures })
  })

  it("asks for points that take dangerous goods and limited quantities, with the type filter", async () => {
    const { get, client: c } = client([json([])])
    await c.search({ postalCode: "00990", filter: "no_outdoor_lockers", dangerousGoods: true, limitedQuantity: true })
    expect(get.mock.calls[0][1]).toMatchObject({
      additionalFeatures: ["outdoors-excluded", "dangerous-goods", "limited-quantity"],
    })
  })

  it("doesn't share cached results between searches with and without the dangerous-goods filter", async () => {
    const { get, client: c } = client([json([]), json([])])
    await c.search({ postalCode: "00990" })
    await c.search({ postalCode: "00990", dangerousGoods: true })
    expect(get).toHaveBeenCalledTimes(2)
  })

  it.each(["Tuntematon postinumero.", "Osoitetta ei löytynyt"])(
    "returns an empty list when Matkahuolto does not know the address (%s)",
    async (text) => {
      const { client: c } = client([unknownAddress(text)])
      await expect(c.search({ postalCode: "00000" })).resolves.toEqual([])
      expect(logger.error).not.toHaveBeenCalled()
    }
  )

  it("reports a search Matkahuolto rejects as invalid data, without logging the address", async () => {
    const { client: c } = client([
      json({ error: { statusCode: 400, message: "Bad request", detail: ["Koekatu 1"], correlationId: "c-1" } }, 400),
    ])

    const result = c.search({ streetAddress: "Koekatu 1", postalCode: "00990" })

    await expect(result).rejects.toBeInstanceOf(MedusaError)
    await expect(result).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("c-1"))
    expect(logger.warn).not.toHaveBeenCalledWith(expect.stringContaining("Koekatu"))
  })

  it.each([
    ["a server error", () => json({ error: { statusCode: 500, correlationId: "c-2" } }, 500)],
    ["a rejected token", () => json({ error: { statusCode: 401 } }, 401)],
    ["a reply that is not JSON", () => ({ status: 200, body: "<html>oops</html>" })],
    ["a reply that is not a list", () => json({ unexpected: true })],
    ["a failed request", () => new MatkahuoltoRequestError("Matkahuolto request failed: fetch failed")],
  ])("reports %s as unavailable and logs it", async (_case, reply) => {
    const { client: c } = client([reply()])
    await expect(c.search({ postalCode: "00990" })).rejects.toBeInstanceOf(PickupPointsUnavailableError)
    expect(logger.error).toHaveBeenCalled()
  })

  it("passes on the reason Matkahuolto refused the credentials", async () => {
    const { client: c } = client([
      new MatkahuoltoRequestError("Matkahuolto refused the client ID and secret (HTTP 401)"),
    ])
    await expect(c.search({ postalCode: "00990" })).rejects.toBeInstanceOf(PickupPointsUnavailableError)
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("refused the client ID and secret"))
  })

  it("caches identical searches regardless of letter case and surrounding spaces", async () => {
    const { get, client: c } = client([json([office("7")]), json([office("8")])])

    await c.search({ city: "Esimerkkilä", filter: "lockers" })
    await c.search({ city: " ESIMERKKILÄ ", filter: "lockers" })
    await c.search({ city: "Esimerkkilä", filter: "all" })

    expect(get).toHaveBeenCalledTimes(2)
  })

  it("does not cache failures", async () => {
    const { client: c } = client([json({}, 500), json([office("7")])])

    await expect(c.search({ postalCode: "00990" })).rejects.toBeInstanceOf(PickupPointsUnavailableError)
    await expect(c.search({ postalCode: "00990" })).resolves.toHaveLength(1)
  })

  it("refetches after the cache expires", async () => {
    const { get, client: c } = client([json([]), json([])], { cacheTtlMs: 0 })

    await c.search({ postalCode: "00990" })
    await c.search({ postalCode: "00990" })

    expect(get).toHaveBeenCalledTimes(2)
  })
})

describe("PickupPointClient.getById", () => {
  it("looks up one pickup point by id", async () => {
    const { get, client: c } = client([json(office("7"))])

    await expect(c.getById("7")).resolves.toMatchObject({ id: "7", name: "TESTIPISTE 7" })
    expect(get).toHaveBeenCalledWith("/pickup-points/7")
  })

  it("also accepts a list, as Matkahuolto's published schema describes", async () => {
    const { client: c } = client([json([office("6"), office("7")])])
    await expect(c.getById("7")).resolves.toMatchObject({ id: "7" })
  })

  it("returns null for an unknown id", async () => {
    const { client: c } = client([json({ error: { statusCode: 404 } }, 404)])
    await expect(c.getById("99999999")).resolves.toBeNull()
  })

  it("returns null without asking Matkahuolto when the id is not a number", async () => {
    const { get, client: c } = client([])
    await expect(c.getById("../auth/token")).resolves.toBeNull()
    await expect(c.getById("abc")).resolves.toBeNull()
    expect(get).not.toHaveBeenCalled()
  })

  it("returns null when Matkahuolto answers with a different pickup point", async () => {
    const { client: c } = client([json(office("8"))])
    await expect(c.getById("7")).resolves.toBeNull()
  })

  it("reports server errors as unavailable", async () => {
    const { client: c } = client([json({}, 503)])
    await expect(c.getById("7")).rejects.toBeInstanceOf(PickupPointsUnavailableError)
  })
})
