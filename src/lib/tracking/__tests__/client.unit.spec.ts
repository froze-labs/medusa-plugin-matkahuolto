import { MatkahuoltoRequestError } from "../../matkahuolto-api"
import { MatkahuoltoTrackingClient, TrackingAuthError, parseTrackingEvents } from "../client"

function fakeFetch(status: number, body: string) {
  return jest.fn().mockResolvedValue({ status, text: async () => body })
}

function client(fetch: jest.Mock, password = "pass") {
  return new MatkahuoltoTrackingClient({ environment: "test", username: "user", password, fetch: fetch as any })
}

const event = {
  eventId: 123,
  shipmentNumber: "MH90000000001",
  parcelNumber: "MH90000000001-1",
  eventCode: "50",
  eventTime: "2026-12-17T10:00:00+02:00",
  eventPlace: "Testikioski Keskusta",
  officeCode: "9999",
}

describe("MatkahuoltoTrackingClient", () => {
  it("sends ids comma-separated with Basic auth to the environment's base URL", async () => {
    const fetch = fakeFetch(200, JSON.stringify({ events: [event] }))

    const events = await client(fetch).track(["MH1", "MH2"])

    const [url, init] = fetch.mock.calls[0]
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe("https://api-test.matkahuolto.fi/api/e-public-api/v5/tracking")
    expect(parsed.searchParams.get("ids")).toBe("MH1,MH2")
    expect(init.method).toBe("GET")
    expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("user:pass").toString("base64")}`)
    expect(events).toHaveLength(1)
  })

  it("refuses an empty list and more than 10 numbers", async () => {
    const fetch = fakeFetch(200, "{}")
    await expect(client(fetch).track([])).rejects.toThrow()
    await expect(client(fetch).track(Array.from({ length: 11 }, (_, i) => `MH${i}`))).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })

  it("maps 401 and 403 to TrackingAuthError whose message names the tracking username and password and contains neither", async () => {
    for (const status of [401, 403]) {
      const error = await client(fakeFetch(status, "<html>401</html>"), "SECRET999").track(["MH1"]).catch((e) => e)
      expect(error).toBeInstanceOf(TrackingAuthError)
      expect(error).toBeInstanceOf(MatkahuoltoRequestError)
      expect(error.message).toContain("Matkahuolto refused the tracking username and password")
      expect(error.message).not.toContain("SECRET999")
      expect(error.message).not.toMatch(/\buser\b/)
    }
  })

  it("throws MatkahuoltoRequestError on 500 and on a 200 HTML body", async () => {
    const failed = await client(fakeFetch(500, "oops")).track(["MH1"]).catch((e) => e)
    expect(failed).toBeInstanceOf(MatkahuoltoRequestError)
    expect(failed).not.toBeInstanceOf(TrackingAuthError)
    expect(failed.message).toContain("500")

    const html = await client(fakeFetch(200, "<!doctype html><html></html>")).track(["MH1"]).catch((e) => e)
    expect(html).toBeInstanceOf(MatkahuoltoRequestError)
  })

  it("throws MatkahuoltoRequestError on a 200 reply without an events list", async () => {
    for (const body of ["{}", "null", JSON.stringify({ errors: [{ errorText: "x" }] })]) {
      const error = await client(fakeFetch(200, body)).track(["MH1"]).catch((e) => e)
      expect(error).toBeInstanceOf(MatkahuoltoRequestError)
      expect(error.message).toContain("no events list")
    }
    await expect(client(fakeFetch(200, JSON.stringify({ events: [] }))).track(["MH1"])).resolves.toEqual([])
  })

  it("logs the reply's errors list as a warning and still returns its events", async () => {
    const logger = { warn: jest.fn() }
    const body = JSON.stringify({
      events: [event],
      errors: [{ errorId: "e1", errorCode: "404", errorText: "Shipment not found" }],
    })
    const tracking = new MatkahuoltoTrackingClient({
      environment: "test",
      username: "user",
      password: "pass",
      fetch: fakeFetch(200, body) as any,
      logger: logger as any,
    })

    const events = await tracking.track(["MH1", "MH2"])

    expect(events).toHaveLength(1)
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(logger.warn.mock.calls[0][0]).toContain("404 Shipment not found")
  })

  it("logs nothing for an empty errors list", async () => {
    const logger = { warn: jest.fn() }
    const tracking = new MatkahuoltoTrackingClient({
      environment: "test",
      username: "user",
      password: "pass",
      fetch: fakeFetch(200, JSON.stringify({ events: [], errors: [] })) as any,
      logger: logger as any,
    })

    await expect(tracking.track(["MH1"])).resolves.toEqual([])
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it("throws MatkahuoltoRequestError when the network fails", async () => {
    const fetch = jest.fn().mockRejectedValue(new Error("socket hang up"))
    await expect(client(fetch).track(["MH1"])).rejects.toBeInstanceOf(MatkahuoltoRequestError)
  })
})

describe("parseTrackingEvents", () => {
  it("reads the documented fields and keeps an integer eventId as a string key", () => {
    const [parsed] = parseTrackingEvents({ events: [event] })
    expect(parsed).toEqual({
      eventKey: "MH90000000001-1|123",
      shipmentNumber: "MH90000000001",
      parcelNumber: "MH90000000001-1",
      code: "50",
      occurredAt: new Date("2026-12-17T08:00:00.000Z"),
      place: "Testikioski Keskusta",
      officeCode: "9999",
      storedUntil: null,
      raw: event,
    })
  })

  it("keeps a string eventId", () => {
    expect(parseTrackingEvents({ events: [{ ...event, eventId: "abc-1" }] })[0].eventKey).toBe("MH90000000001-1|abc-1")
  })

  it("keys events by parcel and eventId, so parcels that reuse an eventId stay apart", () => {
    const [a, b] = parseTrackingEvents({
      events: [
        { ...event, eventId: 1, parcelNumber: "P1" },
        { ...event, eventId: 1, parcelNumber: "P2" },
      ],
    })
    expect(a.eventKey).not.toBe(b.eventKey)
    expect(parseTrackingEvents({ events: [{ ...event, eventId: 7, parcelNumber: undefined }] })[0].eventKey).toBe("|7")
  })

  it("derives a stable 16-character key when eventId is missing", () => {
    const { eventId: _id, ...withoutId } = event
    const a = parseTrackingEvents({ events: [withoutId] })[0].eventKey
    const b = parseTrackingEvents({ events: [withoutId] })[0].eventKey
    const c = parseTrackingEvents({ events: [{ ...withoutId, eventCode: "60" }] })[0].eventKey
    expect(a).toMatch(/^[0-9a-f]{16}$/)
    expect(a).toBe(b)
    expect(c).not.toBe(a)
  })

  it("reads eventTime as epoch seconds", () => {
    expect(parseTrackingEvents({ events: [{ ...event, eventTime: 1765958400 }] })[0].occurredAt).toEqual(
      new Date(1765958400000)
    )
  })

  it("reads a time without an offset as Finnish local time, winter and summer", () => {
    expect(parseTrackingEvents({ events: [{ ...event, eventTime: "2026-12-17T10:00:00" }] })[0].occurredAt.toISOString()).toBe(
      "2026-12-17T08:00:00.000Z"
    )
    expect(parseTrackingEvents({ events: [{ ...event, eventTime: "2026-07-01T10:00:00" }] })[0].occurredAt.toISOString()).toBe(
      "2026-07-01T07:00:00.000Z"
    )
  })

  it("skips events without a code or with an unreadable time, warning once each", () => {
    const logger = { warn: jest.fn() }
    const parsed = parseTrackingEvents(
      { events: [{ ...event, eventCode: undefined }, { ...event, eventTime: "not a time" }, event] },
      logger
    )
    expect(parsed).toHaveLength(1)
    expect(logger.warn).toHaveBeenCalledTimes(2)
  })

  it("never keeps the recipient's name", () => {
    const [parsed] = parseTrackingEvents({ events: [{ ...event, eventCode: "60", signature: "Testi Vastaanottaja" }] })
    expect(parsed.raw).not.toHaveProperty("signature")
    expect(JSON.stringify(parsed)).not.toContain("Testi Vastaanottaja")
  })

  it("returns no events for a body without an events list", () => {
    expect(parseTrackingEvents({})).toEqual([])
    expect(parseTrackingEvents({ events: "x" })).toEqual([])
    expect(parseTrackingEvents(null)).toEqual([])
  })

  it("parses storedUntil like eventTime and turns empty strings into null", () => {
    const [parsed] = parseTrackingEvents({
      events: [{ ...event, storedUntil: "2026-12-31T23:59:00", eventPlace: "", officeCode: "", parcelNumber: "" }],
    })
    expect(parsed.storedUntil?.toISOString()).toBe("2026-12-31T21:59:00.000Z")
    expect(parsed.place).toBeNull()
    expect(parsed.officeCode).toBeNull()
    expect(parsed.parcelNumber).toBeNull()
  })
})
