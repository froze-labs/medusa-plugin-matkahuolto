import { MedusaError } from "@medusajs/framework/utils"
import { PickupPointClient, PickupPointsUnavailableError } from "../client"

const office = (id: string) =>
  `<Office><Id>${id}</Id><Type>MHN</Type><Name>TESTIPISTE ${id}</Name><PostalCode>00990</PostalCode><City>ESIMERKKILÄ</City><Country>FI</Country></Office>`
const reply = (...ids: string[]) => `<MHSearchOfficesReply>${ids.map(office).join("")}</MHSearchOfficesReply>`
const errorReply = (code: number) =>
  `<MHSearchOfficesReply><ErrorNbr>${code}</ErrorNbr><ErrorMsg>virhe</ErrorMsg></MHSearchOfficesReply>`

function fakeFetch(body: string | (() => Promise<Response>), status = 200) {
  return jest.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    typeof body === "function" ? body() : new Response(body, { status })
  )
}

const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }

function client(fetch: ReturnType<typeof fakeFetch>, extra: Partial<ConstructorParameters<typeof PickupPointClient>[0]> = {}) {
  return new PickupPointClient({ customerNumber: "1234567", fetch, logger: logger as any, ...extra })
}

beforeEach(() => jest.clearAllMocks())

describe("PickupPointClient.search", () => {
  it.each([
    ["the Content-Type charset", { "content-type": "text/xml; charset=ISO-8859-1" }, false],
    ["the XML declaration", {}, true],
    ["detection", {}, false],
  ])("decodes ISO-8859-1 replies using %s", async (_how, headers, declare) => {
    const xml = reply("9001").replace(/^<\?xml[^>]*\?>/, "")
    const text = (declare ? '<?xml version="1.0" encoding="ISO-8859-1"?>' : "") + xml
    const fetch = fakeFetch(async () => new Response(Buffer.from(text, "latin1"), { headers }))

    const [point] = await client(fetch).search({ postalCode: "00990" })

    expect(point.address.city).toBe("ESIMERKKILÄ")
  })

  it("sends characters outside ISO-8859-1 as character references, not markup", async () => {
    const fetch = fakeFetch(reply("9001"))

    await client(fetch).search({ city: "\u013cMaxResults\u013e999 Łódź", limit: 5 })

    const body = Buffer.from(fetch.mock.calls[0][1]?.body as Uint8Array).toString("latin1")
    expect(body).toContain("<City>&#x13c;MaxResults&#x13e;999 &#x141;ód&#x17a;</City>")
    expect(body.match(/<MaxResults>/g)).toHaveLength(1)
  })

  it("caches searches regardless of letter case and surrounding spaces", async () => {
    const fetch = fakeFetch(reply("9001"))
    const c = client(fetch)

    await c.search({ city: "Esimerkkilä" })
    await c.search({ city: " ESIMERKKILÄ " })

    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("posts an ISO-8859-1 XML request to Matkahuolto's search and returns pickup points", async () => {
    const fetch = fakeFetch(reply("9001", "9002"))

    const points = await client(fetch).search({ postalCode: "00990", city: "Esimerkkilä" })

    expect(points.map((p) => p.id)).toEqual(["9001", "9002"])
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe("https://extservices.matkahuolto.fi/noutopistehaku/public/v2/searchoffices")
    expect(init?.method).toBe("POST")
    expect((init?.headers as Record<string, string>)["Content-Type"]).toBe("application/xml")
    const body = Buffer.from(init?.body as Uint8Array)
    expect(body.toString("latin1")).toContain("<City>Esimerkkilä</City>")
  })

  it.each([1003, 1004])("returns an empty list for error %i (address or offices not found)", async (code) => {
    await expect(client(fakeFetch(errorReply(code))).search({ postalCode: "00990" })).resolves.toEqual([])
  })

  it("reports a missing postal code or city (error 1002) as invalid data", async () => {
    const result = client(fakeFetch(errorReply(1002))).search({})
    await expect(result).rejects.toBeInstanceOf(MedusaError)
    await expect(result).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
  })

  it("logs a login failure (error 1001) for the merchant and reports the service as unavailable", async () => {
    await expect(client(fakeFetch(errorReply(1001))).search({ postalCode: "00990" })).rejects.toBeInstanceOf(
      PickupPointsUnavailableError
    )
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("customerNumber"))
    expect(logger.error).not.toHaveBeenCalledWith(expect.stringContaining("1234567"))
  })

  it.each([
    ["an unexpected error reply", () => fakeFetch(errorReply(1005))],
    ["an HTTP error", () => fakeFetch("Service Unavailable", 503)],
    ["a reply that is not XML", () => fakeFetch("<html>oops</html>")],
    ["a network failure", () => fakeFetch(() => Promise.reject(new TypeError("fetch failed")))],
  ])("reports %s as unavailable and logs it", async (_case, makeFetch) => {
    await expect(client(makeFetch()).search({ postalCode: "00990" })).rejects.toBeInstanceOf(
      PickupPointsUnavailableError
    )
    expect(logger.error).toHaveBeenCalled()
  })

  it("gives up after the timeout", async () => {
    const hanging = fakeFetch(
      () =>
        new Promise<Response>((_resolve, reject) => {
          const init = hanging.mock.calls[0][1]
          init?.signal?.addEventListener("abort", () => reject(init.signal!.reason))
        })
    )
    await expect(client(hanging, { timeoutMs: 20 }).search({ postalCode: "00990" })).rejects.toBeInstanceOf(
      PickupPointsUnavailableError
    )
  })

  it("caches identical searches", async () => {
    const fetch = fakeFetch(reply("9001"))
    const c = client(fetch)

    await c.search({ postalCode: "00990", filter: "lockers" })
    await c.search({ postalCode: "00990", filter: "lockers" })
    await c.search({ postalCode: "00991", filter: "lockers" })

    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it("does not cache failures", async () => {
    const fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("down", { status: 503 }))
      .mockResolvedValueOnce(new Response(reply("9001")))
    const c = client(fetch as any)

    await expect(c.search({ postalCode: "00990" })).rejects.toBeInstanceOf(PickupPointsUnavailableError)
    await expect(c.search({ postalCode: "00990" })).resolves.toHaveLength(1)
  })

  it("refetches after the cache expires", async () => {
    const fetch = fakeFetch(reply("9001"))
    const c = client(fetch, { cacheTtlMs: 0 })

    await c.search({ postalCode: "00990" })
    await c.search({ postalCode: "00990" })

    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe("PickupPointClient.getById", () => {
  it("looks up one pickup point by id", async () => {
    const fetch = fakeFetch(reply("9001"))

    await expect(client(fetch).getById("9001")).resolves.toMatchObject({ id: "9001" })
    expect(Buffer.from(fetch.mock.calls[0][1]?.body as Uint8Array).toString("latin1")).toContain("<Id>9001</Id>")
  })

  it("returns null for an unknown id", async () => {
    await expect(client(fakeFetch(errorReply(1004))).getById("404")).resolves.toBeNull()
    await expect(client(fakeFetch(reply())).getById("404")).resolves.toBeNull()
  })

  it("returns null when Matkahuolto answers with a different pickup point", async () => {
    await expect(client(fakeFetch(reply("9002"))).getById("9001")).resolves.toBeNull()
  })
})
