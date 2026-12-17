import { MedusaService } from "@medusajs/framework/utils"
import type { ParsedTrackingEvent } from "../../lib/tracking/client"
import TrackingEvent from "./models/tracking-event"
import TrackingShipment from "./models/tracking-shipment"

class MatkahuoltoTrackingModuleService extends MedusaService({ TrackingEvent, TrackingShipment }) {
  /**
   * Stores the events not stored yet (by shipment number and event key) for a fulfillment, and
   * returns how many were new.
   */
  async saveNewEvents(
    fulfillmentId: string,
    events: ParsedTrackingEvent[],
    statusOf: (code: string) => string | null
  ): Promise<number> {
    const rows = events
      .filter((e) => e.shipmentNumber)
      .map((e) => ({
        fulfillment_id: fulfillmentId,
        shipment_number: e.shipmentNumber as string,
        parcel_number: e.parcelNumber,
        event_key: e.eventKey,
        code: e.code,
        status: statusOf(e.code),
        occurred_at: e.occurredAt,
        place: e.place,
        office_code: e.officeCode,
        stored_until: e.storedUntil,
        raw: e.raw,
      }))
    if (rows.length === 0) return 0

    const existing = await this.listTrackingEvents(
      { shipment_number: [...new Set(rows.map((r) => r.shipment_number))] },
      { select: ["shipment_number", "event_key"] }
    )
    const seen = new Set(existing.map((e) => `${e.shipment_number}|${e.event_key}`))
    const fresh = rows.filter((r) => {
      const key = `${r.shipment_number}|${r.event_key}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (fresh.length === 0) return 0
    try {
      await this.createTrackingEvents(fresh)
      return fresh.length
    } catch {
      // Another run (the job, or "Check now") may have saved some of them meanwhile: save one at a
      // time, and let an event fail only if it still isn't stored.
      let added = 0
      for (const row of fresh) {
        try {
          await this.createTrackingEvents(row)
          added++
        } catch (error) {
          const [stored] = await this.listTrackingEvents(
            { shipment_number: row.shipment_number, event_key: row.event_key },
            { select: ["id"] }
          )
          if (!stored) throw error
        }
      }
      return added
    }
  }
}

export default MatkahuoltoTrackingModuleService
