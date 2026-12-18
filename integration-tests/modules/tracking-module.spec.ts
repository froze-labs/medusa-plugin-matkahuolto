import path from "path"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { TEST_DB_NAME } from "../database"

jest.setTimeout(60 * 1000)

type ParsedEvent = {
  eventKey: string
  shipmentNumber: string | null
  parcelNumber: string | null
  code: string
  occurredAt: Date
  place: string | null
  officeCode: string | null
  storedUntil: Date | null
  raw: Record<string, unknown>
}

function event(key: string, code = "45"): ParsedEvent {
  return {
    eventKey: key,
    shipmentNumber: "MH90000000001",
    parcelNumber: "MH90000000001-1",
    code,
    occurredAt: new Date("2026-12-17T08:00:00Z"),
    place: "Testikioski Keskusta",
    officeCode: null,
    storedUntil: null,
    raw: { eventId: key },
  }
}

const statusOf = (code: string) => (code === "50" ? "ready_for_pickup" : "in_transit")

moduleIntegrationTestRunner<any>({
  moduleName: "matkahuoltoTracking",
  dbName: TEST_DB_NAME,
  // The built package, as merchants load it: run `npm run build` first.
  resolve: path.dirname(require.resolve("@froze-labs/medusa-plugin-matkahuolto/modules/matkahuolto-tracking")),
  testSuite: ({ service }) => {
    describe("Matkahuolto tracking module", () => {
      it("saveNewEvents inserts new events and skips ones already stored", async () => {
        expect(await service.saveNewEvents("ful_1", [event("1"), event("2")], statusOf)).toBe(2)
        expect(await service.saveNewEvents("ful_1", [event("1"), event("2"), event("3", "50")], statusOf)).toBe(1)

        const stored = await service.listTrackingEvents({ fulfillment_id: "ful_1" })
        expect(stored).toHaveLength(3)
        expect(stored.find((e: any) => e.event_key === "3")).toMatchObject({
          shipment_number: "MH90000000001",
          parcel_number: "MH90000000001-1",
          code: "50",
          status: "ready_for_pickup",
          place: "Testikioski Keskusta",
          raw: { eventId: "3" },
        })
      })

      it("saveNewEvents tolerates another run saving the same events at the same time", async () => {
        const list = [event("c1"), event("c2")].map((e) => ({ ...e, shipmentNumber: "MH90000000009" }))
        const counts = await Promise.all([
          service.saveNewEvents("ful_9", list, statusOf),
          service.saveNewEvents("ful_9", list, statusOf),
        ])
        expect(counts[0] + counts[1]).toBe(2)
        expect(await service.listTrackingEvents({ fulfillment_id: "ful_9" })).toHaveLength(2)
      })

      it("the unique key rejects a duplicate shipment_number + event_key", async () => {
        const row = {
          fulfillment_id: "ful_2",
          shipment_number: "MH90000000002",
          event_key: "dup",
          code: "45",
          occurred_at: new Date(),
          raw: {},
        }
        await service.createTrackingEvents(row)
        await expect(service.createTrackingEvents(row)).rejects.toThrow()
      })

      it("tracking shipments are unique per fulfillment", async () => {
        await service.createTrackingShipments({ fulfillment_id: "ful_3", shipment_number: "MH90000000003" })
        await expect(
          service.createTrackingShipments({ fulfillment_id: "ful_3", shipment_number: "MH90000000003" })
        ).rejects.toThrow()
        const [row] = await service.listTrackingShipments({ fulfillment_id: "ful_3" })
        expect(row).toMatchObject({ announced_status: null, stopped_reason: null })
      })
    })
  },
})
