import {
  codeDescription,
  isFinalStatus,
  shipmentStatus,
  statusForCode,
  statusRank,
  type StatusEvent,
  type TrackingStatus,
} from "../status"

function ev(parcel: string | null, code: string, minute: number, extra: Partial<StatusEvent> = {}): StatusEvent {
  return {
    parcel_number: parcel,
    code,
    status: statusForCode(code),
    occurred_at: new Date(Date.UTC(2026, 11, 17, 10, minute)),
    place: null,
    stored_until: null,
    ...extra,
  }
}

describe("statusForCode", () => {
  const table: [string, TrackingStatus | null][] = [
    ["02", "registered"],
    ...["08", "10", "12", "15", "25", "35", "40", "41", "45", "46", "47", "48"].map(
      (c) => [c, "in_transit"] as [string, TrackingStatus]
    ),
    ...["50", "55", "56", "57"].map((c) => [c, "ready_for_pickup"] as [string, TrackingStatus]),
    ["60", "delivered"],
    ["61", "delivered"],
    ["62", "cancelled"],
    ["65", null],
    ["70", "returned"],
    ["97", "delivery_failed"],
    ["99", null],
  ]
  it.each(table)("maps %s to %s", (code, status) => {
    expect(statusForCode(code)).toBe(status)
  })
})

describe("statusRank and isFinalStatus", () => {
  it("orders statuses by progress", () => {
    expect(statusRank(null)).toBe(-1)
    expect(statusRank("registered")).toBeLessThan(statusRank("in_transit"))
    expect(statusRank("in_transit")).toBeLessThan(statusRank("delivery_failed"))
    expect(statusRank("delivery_failed")).toBeLessThan(statusRank("ready_for_pickup"))
    expect(statusRank("ready_for_pickup")).toBeLessThan(statusRank("delivered"))
    expect(statusRank("delivered")).toBeLessThan(statusRank("returned"))
    expect(statusRank("returned")).toBe(statusRank("cancelled"))
  })

  it("treats delivered, returned and cancelled as final", () => {
    expect(["delivered", "returned", "cancelled"].every((s) => isFinalStatus(s as TrackingStatus))).toBe(true)
    expect(isFinalStatus("ready_for_pickup")).toBe(false)
    expect(isFinalStatus("delivery_failed")).toBe(false)
  })
})

describe("shipmentStatus", () => {
  it("a single parcel takes its latest mapped event's status, ignoring unmapped codes", () => {
    const events = [ev("P1", "45", 1), ev("P1", "65", 2)]
    expect(shipmentStatus(events, 1)).toMatchObject({ status: "in_transit", event: events[0] })
  })

  it("ties by time keep input order", () => {
    const events = [ev("P1", "45", 1), ev("P1", "50", 1)]
    expect(shipmentStatus(events, 1).status).toBe("ready_for_pickup")
  })

  it("two of three parcels ready → in_transit (capped until every expected parcel is seen)", () => {
    expect(shipmentStatus([ev("P1", "50", 1), ev("P2", "50", 2)], 3).status).toBe("in_transit")
  })

  it("three of three ready → ready_for_pickup, storedUntil is the earliest", () => {
    const early = new Date("2026-12-24T00:00:00Z")
    const result = shipmentStatus(
      [
        ev("P1", "50", 1, { stored_until: new Date("2026-12-25T00:00:00Z") }),
        ev("P2", "50", 2, { stored_until: early }),
        ev("P3", "50", 3, { stored_until: new Date("2026-12-26T00:00:00Z"), place: "Testikioski Keskusta" }),
      ],
      3
    )
    expect(result.status).toBe("ready_for_pickup")
    expect(result.storedUntil).toEqual(early)
    expect(result.event?.parcel_number).toBe("P3")
  })

  it("one delivered, one ready → ready_for_pickup", () => {
    expect(shipmentStatus([ev("P1", "60", 5), ev("P2", "50", 2)], 2).status).toBe("ready_for_pickup")
  })

  it("all delivered → delivered, event is the latest delivery", () => {
    const result = shipmentStatus([ev("P1", "60", 9), ev("P2", "61", 4)], 2)
    expect(result.status).toBe("delivered")
    expect(result.event?.parcel_number).toBe("P1")
  })

  it("any parcel returned → returned", () => {
    expect(shipmentStatus([ev("P1", "60", 1), ev("P2", "70", 2)], 2).status).toBe("returned")
  })

  it("any parcel cancelled → cancelled", () => {
    expect(shipmentStatus([ev("P1", "45", 1), ev("P2", "62", 2)], 2).status).toBe("cancelled")
  })

  it("events without parcel_number count as one parcel", () => {
    expect(shipmentStatus([ev(null, "45", 1), ev(null, "60", 2)], 1).status).toBe("delivered")
  })

  it("a shipment-level event without a parcel number doesn't hold back parcels that have one", () => {
    expect(shipmentStatus([ev(null, "02", 1), ev("P1", "45", 2), ev("P1", "60", 3)], 1).status).toBe("delivered")
  })

  it("an event without a parcel number doesn't stand in for a missing parcel", () => {
    expect(shipmentStatus([ev(null, "60", 1), ev("P1", "60", 2)], 2).status).toBe("in_transit")
  })

  it("a cancellation without a parcel number still cancels a shipment whose parcels are named", () => {
    expect(shipmentStatus([ev("P1", "45", 1), ev(null, "62", 2)], 1).status).toBe("cancelled")
  })

  it("no mapped events → status null", () => {
    expect(shipmentStatus([ev("P1", "65", 1)], 1)).toEqual({ status: null, event: null, storedUntil: null })
    expect(shipmentStatus([], 1).status).toBeNull()
  })

  it("one parcel delivery_failed, another ready → delivery_failed", () => {
    expect(shipmentStatus([ev("P1", "97", 1), ev("P2", "50", 2)], 2).status).toBe("delivery_failed")
  })
})

describe("codeDescription", () => {
  it("describes known codes in words and falls back for unknown ones", () => {
    expect(codeDescription("50")).not.toBe("Event 50")
    expect(codeDescription("50").length).toBeGreaterThan(0)
    expect(codeDescription("99")).toBe("Event 99")
  })
})
