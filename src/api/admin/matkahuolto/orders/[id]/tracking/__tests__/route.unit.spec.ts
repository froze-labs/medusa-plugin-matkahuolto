import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

const options = jest.fn()
jest.mock("../../../../../../../lib/plugin-options", () => ({ getPluginOptions: () => options() }))
jest.mock("../../../../../../../lib/tracking/sync", () => ({
  findOpenShipments: jest.fn(),
  syncShipments: jest.fn(),
  trackingSyncDeps: jest.fn(),
}))

import { GET, POST } from "../route"
import { findOpenShipments, syncShipments, trackingSyncDeps } from "../../../../../../../lib/tracking/sync"

const base = { clientId: "x", clientSecret: "y", environment: "test" }
const withTracking = { ...base, tracking: { username: "u", password: "p" } }

const fulfillments = [
  {
    id: "ful_1",
    provider_id: "matkahuolto_matkahuolto",
    delivered_at: null,
    canceled_at: null,
    data: { matkahuolto: { shipment_number: "MH90000000001", parcel_count: 1 } },
  },
  { id: "ful_2", provider_id: "manual_manual", delivered_at: null, canceled_at: null, data: {} },
  {
    id: "ful_3",
    provider_id: "matkahuolto_matkahuolto",
    delivered_at: null,
    canceled_at: null,
    data: { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH-RETURN" } },
  },
]

const events = [
  {
    fulfillment_id: "ful_1",
    shipment_number: "MH90000000001",
    parcel_number: "P1",
    code: "45",
    status: "in_transit",
    occurred_at: new Date("2026-12-17T08:00:00Z"),
    place: "Terminaali",
    stored_until: null,
    created_at: new Date("2026-12-17T08:30:00Z"),
  },
  {
    fulfillment_id: "ful_1",
    shipment_number: "MH90000000001",
    parcel_number: "P1",
    code: "50",
    status: "ready_for_pickup",
    occurred_at: new Date("2026-12-17T09:00:00Z"),
    place: "Testikioski Keskusta",
    stored_until: new Date("2026-12-31T21:59:00Z"),
    created_at: new Date("2026-12-17T09:30:00Z"),
  },
]

function request() {
  const graph = jest.fn().mockResolvedValue({ data: [{ id: "order_1", fulfillments }] })
  const tracking = { listTrackingEvents: jest.fn().mockResolvedValue(events) }
  const req = {
    params: { id: "order_1" },
    scope: {
      resolve: (key: string) =>
        key === ContainerRegistrationKeys.QUERY ? { graph } : key === "matkahuoltoTracking" ? tracking : undefined,
    },
  }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any, graph, tracking }
}

beforeEach(() => jest.clearAllMocks())

describe("GET /admin/matkahuolto/orders/:id/tracking", () => {
  it("GET lists outgoing shipments with events newest first and descriptions, excluding returns and other providers", async () => {
    options.mockReturnValue(withTracking)
    const { req, res, graph, tracking } = request()

    await GET(req, res)

    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "order", filters: { id: "order_1" } }))
    expect(tracking.listTrackingEvents).toHaveBeenCalledWith({ fulfillment_id: ["ful_1"] }, { order: { occurred_at: "DESC" } })
    const body = res.json.mock.calls[0][0]
    expect(body.configured).toBe(true)
    expect(body.shipments).toHaveLength(1)
    expect(body.shipments[0]).toMatchObject({
      fulfillment_id: "ful_1",
      shipment_number: "MH90000000001",
      parcel_count: 1,
      status: "ready_for_pickup",
      delivered: false,
      canceled: false,
      last_updated_at: "2026-12-17T09:30:00.000Z",
    })
    expect(body.shipments[0].events.map((e: any) => e.code)).toEqual(["50", "45"])
    expect(body.shipments[0].events[0]).toEqual({
      code: "50",
      description: expect.any(String),
      status: "ready_for_pickup",
      occurred_at: "2026-12-17T09:00:00.000Z",
      place: "Testikioski Keskusta",
      parcel_number: "P1",
      stored_until: "2026-12-31T21:59:00.000Z",
    })
    expect(body.shipments[0].events[0].description).not.toBe("Event 50")
  })

  it("GET reports configured false without tracking options", async () => {
    options.mockReturnValue(base)
    const { req, res } = request()
    await GET(req, res)
    expect(res.json.mock.calls[0][0].configured).toBe(false)
  })
})

describe("POST /admin/matkahuolto/orders/:id/tracking", () => {
  it("POST refuses when tracking isn't configured", async () => {
    options.mockReturnValue(base)
    const { req, res } = request()
    await expect(POST(req, res)).rejects.toThrow("Tracking isn't set up")
    expect(syncShipments).not.toHaveBeenCalled()
  })

  it("POST syncs only this order's fulfillments and returns the refreshed list", async () => {
    options.mockReturnValue(withTracking)
    ;(trackingSyncDeps as jest.Mock).mockReturnValue({ fake: "deps" })
    ;(findOpenShipments as jest.Mock).mockResolvedValue([{ fulfillment_id: "ful_1" }])
    ;(syncShipments as jest.Mock).mockResolvedValue({ auth_failed: false })
    const { req, res } = request()

    await POST(req, res)

    expect(findOpenShipments).toHaveBeenCalledWith({ fake: "deps" }, { fulfillmentIds: ["ful_1"] })
    expect(syncShipments).toHaveBeenCalledWith([{ fulfillment_id: "ful_1" }], { fake: "deps" })
    expect(res.json.mock.calls[0][0].shipments[0].fulfillment_id).toBe("ful_1")
  })

  it("POST reports refused tracking credentials", async () => {
    options.mockReturnValue(withTracking)
    ;(findOpenShipments as jest.Mock).mockResolvedValue([{ fulfillment_id: "ful_1" }])
    ;(syncShipments as jest.Mock).mockResolvedValue({ auth_failed: true })
    const { req, res } = request()
    await expect(POST(req, res)).rejects.toThrow("Matkahuolto refused the tracking username and password")
  })
})
