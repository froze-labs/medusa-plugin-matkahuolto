import { MatkahuoltoRequestError } from "../../matkahuolto-api"
import { TrackingAuthError, type ParsedTrackingEvent } from "../client"
import {
  findOpenShipments,
  shipmentEventName,
  syncShipments,
  type OpenShipment,
  type TrackingSyncDeps,
} from "../sync"

type Row = Record<string, any>

/** An in-memory stand-in for the tracking module's service. */
function fakeTracking() {
  const events: Row[] = []
  const shipments: Row[] = []
  let n = 0
  const service = {
    events,
    shipments,
    saveNewEvents: jest.fn(async (fulfillmentId: string, list: ParsedTrackingEvent[], statusOf: (c: string) => string | null) => {
      let added = 0
      for (const e of list) {
        if (events.some((r) => r.shipment_number === e.shipmentNumber && r.event_key === e.eventKey)) continue
        events.push({
          id: `ev_${++n}`,
          fulfillment_id: fulfillmentId,
          shipment_number: e.shipmentNumber,
          parcel_number: e.parcelNumber,
          event_key: e.eventKey,
          code: e.code,
          status: statusOf(e.code),
          occurred_at: e.occurredAt,
          place: e.place,
          office_code: e.officeCode,
          stored_until: e.storedUntil,
          raw: e.raw,
          created_at: new Date(),
        })
        added++
      }
      return added
    }),
    listTrackingEvents: jest.fn(async (filter: { fulfillment_id: string | string[] }) => {
      const ids = [filter.fulfillment_id].flat()
      return events.filter((e) => ids.includes(e.fulfillment_id))
    }),
    listTrackingShipments: jest.fn(async (filter: { fulfillment_id: string | string[] }) => {
      const ids = [filter.fulfillment_id].flat()
      return shipments.filter((s) => ids.includes(s.fulfillment_id))
    }),
    createTrackingShipments: jest.fn(async (input: Row) => {
      const row = { id: `sh_${++n}`, announced_status: null, stopped_reason: null, ...input }
      shipments.push(row)
      return row
    }),
    updateTrackingShipments: jest.fn(async (input: Row) => {
      const row = shipments.find((s) => s.id === input.id)!
      Object.assign(row, input)
      return row
    }),
  }
  return service
}

function parsed(shipment: string, parcel: string | null, code: string, minute: number, extra: Partial<ParsedTrackingEvent> = {}): ParsedTrackingEvent {
  return {
    eventKey: `${shipment}-${parcel}-${code}-${minute}`,
    shipmentNumber: shipment,
    parcelNumber: parcel,
    code,
    occurredAt: new Date(Date.UTC(2026, 11, 17, 8, minute)),
    place: null,
    officeCode: null,
    storedUntil: null,
    raw: {},
    ...extra,
  }
}

function open(n: number, extra: Partial<OpenShipment> = {}): OpenShipment {
  return {
    fulfillment_id: `ful_${n}`,
    order_id: `order_${n}`,
    order_canceled: false,
    shipment_number: `MH9000000000${n}`,
    parcel_count: 1,
    ...extra,
  }
}

function deps(replies: (numbers: string[]) => ParsedTrackingEvent[] | Promise<ParsedTrackingEvent[]>) {
  const tracking = fakeTracking()
  const d = {
    query: { graph: jest.fn() },
    tracking,
    client: { track: jest.fn(async (numbers: string[]) => replies(numbers)) },
    markDelivered: jest.fn(async () => {}),
    events: { emit: jest.fn(async () => {}) },
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    now: () => new Date("2026-12-17T12:00:00Z"),
  }
  return d as typeof d & TrackingSyncDeps
}

describe("findOpenShipments", () => {
  const fulfillment = (id: string, extra: Row = {}) => ({
    id,
    provider_id: "matkahuolto_matkahuolto",
    created_at: "2026-12-10T10:00:00Z",
    data: { matkahuolto: { shipment_number: `MH-${id}`, parcel_count: 2 } },
    order: { id: `order_${id}`, status: "pending" },
    ...extra,
  })

  it("filters to open outgoing Matkahuolto fulfillments of the last 60 days", async () => {
    const d = deps(() => [])
    d.query.graph.mockResolvedValue({
      data: [
        fulfillment("a"),
        fulfillment("b", { provider_id: "manual_manual" }),
        fulfillment("c", { data: { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH-c" } } }),
        fulfillment("d", { data: {} }),
        fulfillment("e", { order: null }),
        fulfillment("f", { order: { id: "order_f", status: "canceled" } }),
      ],
    })

    const result = await findOpenShipments(d)

    expect(d.query.graph).toHaveBeenCalledWith({
      entity: "fulfillment",
      fields: ["id", "provider_id", "data", "created_at", "order.id", "order.status"],
      filters: { delivered_at: null, canceled_at: null, created_at: { $gte: new Date("2026-10-18T12:00:00Z") } },
    })
    expect(result).toEqual([
      { fulfillment_id: "a", order_id: "order_a", order_canceled: false, shipment_number: "MH-a", parcel_count: 2 },
      { fulfillment_id: "f", order_id: "order_f", order_canceled: true, shipment_number: "MH-f", parcel_count: 2 },
    ])
  })

  it("defaults parcel_count to 1 when missing", async () => {
    const d = deps(() => [])
    d.query.graph.mockResolvedValue({ data: [fulfillment("a", { data: { matkahuolto: { shipment_number: "MH-a" } } })] })
    expect((await findOpenShipments(d))[0].parcel_count).toBe(1)
  })

  it("passes fulfillment ids when given", async () => {
    const d = deps(() => [])
    d.query.graph.mockResolvedValue({ data: [] })
    await findOpenShipments(d, { fulfillmentIds: ["a", "b"] })
    expect(d.query.graph.mock.calls[0][0].filters).toMatchObject({ id: ["a", "b"] })
  })
})

describe("syncShipments", () => {
  it("looks up 23 shipments in batches of 10, 10 and 3", async () => {
    const d = deps(() => [])
    const list = Array.from({ length: 23 }, (_, i) => open(i, { shipment_number: `MH${i}` }))

    const result = await syncShipments(list, d)

    expect(d.client.track.mock.calls.map(([numbers]) => numbers.length)).toEqual([10, 10, 3])
    expect(result.looked_up).toBe(23)
  })

  it("saves events and announces ready_for_pickup with place and stored_until", async () => {
    const s = open(1)
    const d = deps(() => [
      parsed(s.shipment_number, "P1", "48", 1),
      parsed(s.shipment_number, "P1", "50", 2, { place: "Testikioski Keskusta", storedUntil: new Date("2026-12-31T21:59:00Z") }),
    ])

    const result = await syncShipments([s], d)

    expect(result).toMatchObject({ new_events: 2, announced: 1, delivered: 0 })
    expect(d.events.emit).toHaveBeenCalledWith({
      name: "matkahuolto.shipment_ready_for_pickup",
      data: {
        order_id: "order_1",
        fulfillment_id: "ful_1",
        shipment_number: s.shipment_number,
        status: "ready_for_pickup",
        code: "50",
        occurred_at: "2026-12-17T08:02:00.000Z",
        parcel_count: 1,
        place: "Testikioski Keskusta",
        stored_until: "2026-12-31T21:59:00.000Z",
      },
    })
    expect(d.tracking.shipments).toEqual([expect.objectContaining({ fulfillment_id: "ful_1", announced_status: "ready_for_pickup" })])
    expect(d.markDelivered).not.toHaveBeenCalled()
  })

  it("marks delivered and announces delivered when every parcel is collected", async () => {
    const s = open(1, { parcel_count: 2 })
    const d = deps(() => [parsed(s.shipment_number, "P1", "60", 1), parsed(s.shipment_number, "P2", "61", 2)])

    const result = await syncShipments([s], d)

    expect(d.markDelivered).toHaveBeenCalledWith("order_1", "ful_1")
    expect(result).toMatchObject({ delivered: 1, announced: 1 })
    expect(d.events.emit).toHaveBeenCalledTimes(1)
    const [{ name, data }] = d.events.emit.mock.calls[0] as any
    expect(name).toBe(shipmentEventName("delivered"))
    expect(data).not.toHaveProperty("place")
    expect(data.parcel_count).toBe(2)
  })

  it("re-running with the same events saves nothing and announces nothing", async () => {
    const s = open(1)
    const d = deps(() => [parsed(s.shipment_number, "P1", "50", 1)])
    await syncShipments([s], d)
    d.events.emit.mockClear()

    const again = await syncShipments([s], d)

    expect(again).toMatchObject({ new_events: 0, announced: 0 })
    expect(d.events.emit).not.toHaveBeenCalled()
    expect(d.tracking.events).toHaveLength(1)
  })

  it("retries marking delivered on the next run when it failed", async () => {
    const s = open(1)
    const d = deps(() => [parsed(s.shipment_number, "P1", "60", 1)])
    d.markDelivered.mockRejectedValueOnce(new Error("database briefly unavailable"))

    const first = await syncShipments([s], d)
    expect(first.delivered).toBe(0)
    expect(d.logger.error).toHaveBeenCalled()

    const second = await syncShipments([s], d)
    expect(second).toMatchObject({ delivered: 1, new_events: 0 })
    expect(d.markDelivered).toHaveBeenCalledTimes(2)
    expect(d.events.emit).toHaveBeenCalledTimes(1)
  })

  it("never announces a lower status after a late scan", async () => {
    const s = open(1, { parcel_count: 2 })
    let reply = [parsed(s.shipment_number, "P1", "50", 1), parsed(s.shipment_number, "P2", "50", 2)]
    const d = deps(() => reply)
    await syncShipments([s], d)
    expect(d.events.emit).toHaveBeenCalledTimes(1)

    reply = [...reply, parsed(s.shipment_number, "P2", "45", 3)]
    await syncShipments([s], d)

    expect(d.events.emit).toHaveBeenCalledTimes(1)
  })

  it("announces only the resulting status when several events arrive in one run", async () => {
    const s = open(1)
    const d = deps(() => [
      parsed(s.shipment_number, "P1", "45", 1),
      parsed(s.shipment_number, "P1", "50", 2),
      parsed(s.shipment_number, "P1", "60", 3),
    ])

    await syncShipments([s], d)

    expect(d.events.emit.mock.calls.map(([m]: any) => m.name)).toEqual(["matkahuolto.shipment_delivered"])
  })

  it("stops a delivered shipment of a cancelled order without marking it", async () => {
    const s = open(1, { order_canceled: true })
    const d = deps(() => [parsed(s.shipment_number, "P1", "60", 1)])

    await syncShipments([s], d)
    expect(d.markDelivered).not.toHaveBeenCalled()
    expect(d.events.emit).not.toHaveBeenCalled()
    expect(d.logger.warn).toHaveBeenCalledTimes(1)
    expect(d.tracking.shipments[0]).toMatchObject({ stopped_reason: "order_canceled" })

    d.client.track.mockClear()
    await syncShipments([s], d)
    expect(d.client.track).not.toHaveBeenCalled()
  })

  it("skips shipments already returned or cancelled", async () => {
    const d = deps(() => [])
    d.tracking.shipments.push(
      { id: "sh_a", fulfillment_id: "ful_1", shipment_number: "MH1", announced_status: "returned", stopped_reason: null },
      { id: "sh_b", fulfillment_id: "ful_2", shipment_number: "MH2", announced_status: "cancelled", stopped_reason: null }
    )

    const result = await syncShipments([open(1), open(2), open(3)], d)

    expect(d.client.track).toHaveBeenCalledWith([open(3).shipment_number])
    expect(result.looked_up).toBe(1)
  })

  it("stops the run on TrackingAuthError and logs once", async () => {
    const d = deps(() => {
      throw new TrackingAuthError(401)
    })
    const list = Array.from({ length: 15 }, (_, i) => open(i))

    const result = await syncShipments(list, d)

    expect(result.auth_failed).toBe(true)
    expect(d.client.track).toHaveBeenCalledTimes(1)
    expect(d.logger.error).toHaveBeenCalledTimes(1)
    expect(d.logger.error.mock.calls[0][0]).toContain("Matkahuolto refused the tracking username and password")
  })

  it("logs a failed batch and continues with the next", async () => {
    let call = 0
    const list = Array.from({ length: 11 }, (_, i) => open(i, { shipment_number: `MH${i}` }))
    const d = deps((numbers) => {
      if (call++ === 0) throw new MatkahuoltoRequestError("Matkahuolto tracking reply was not JSON")
      return [parsed(numbers[0], null, "50", 1)]
    })

    const result = await syncShipments(list, d)

    expect(result).toMatchObject({ failed_batches: 1, new_events: 1, auth_failed: false })
    expect(d.logger.error).toHaveBeenCalledTimes(1)
    expect(d.logger.error.mock.calls[0][0]).toContain("MH0")
  })

  it("logs a failure on one shipment and carries on with the others", async () => {
    const list = [open(1), open(2)]
    const d = deps((numbers) => numbers.map((n) => parsed(n, "P1", "50", 1)))
    d.tracking.saveNewEvents.mockRejectedValueOnce(new Error("duplicate key value violates unique constraint"))

    const result = await syncShipments(list, d)

    expect(result).toMatchObject({ failed_shipments: 1, new_events: 1, announced: 1 })
    expect(d.logger.error).toHaveBeenCalledWith(expect.stringContaining(open(1).shipment_number))
    expect(d.events.emit.mock.calls.map(([m]: any) => m.data.fulfillment_id)).toEqual(["ful_2"])
  })

  it("updates the shipment row another run created meanwhile instead of failing", async () => {
    const s = open(1)
    const d = deps(() => [parsed(s.shipment_number, "P1", "50", 1)])
    d.tracking.createTrackingShipments.mockImplementationOnce(async () => {
      d.tracking.shipments.push({ id: "sh_other", fulfillment_id: "ful_1", shipment_number: s.shipment_number, announced_status: "ready_for_pickup", stopped_reason: null })
      throw new Error("duplicate key value violates unique constraint")
    })

    const result = await syncShipments([s], d)

    expect(result.failed_shipments).toBe(0)
    expect(d.tracking.updateTrackingShipments).toHaveBeenCalledWith({ id: "sh_other", announced_status: "ready_for_pickup" })
  })

  it("ignores events for numbers not asked for or without a shipment number", async () => {
    const s = open(1)
    const d = deps(() => [
      parsed("MH-SOMEONE-ELSE", null, "60", 1),
      { ...parsed(s.shipment_number, null, "60", 2), shipmentNumber: null },
    ])

    const result = await syncShipments([s], d)

    expect(result.new_events).toBe(0)
    expect(d.tracking.events).toHaveLength(0)
    expect(d.markDelivered).not.toHaveBeenCalled()
    expect(d.logger.warn).toHaveBeenCalled()
  })

  it("a multi-parcel shipment with events for only some parcels is not marked delivered", async () => {
    const s = open(1, { parcel_count: 3 })
    const d = deps(() => [parsed(s.shipment_number, "P1", "60", 1), parsed(s.shipment_number, "P2", "60", 2)])

    await syncShipments([s], d)

    expect(d.markDelivered).not.toHaveBeenCalled()
    expect(d.events.emit.mock.calls.map(([m]: any) => m.name)).toEqual(["matkahuolto.shipment_in_transit"])
  })
})
