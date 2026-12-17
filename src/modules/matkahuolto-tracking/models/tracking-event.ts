import { model } from "@medusajs/framework/utils"

/** One Matkahuolto tracking event of an outgoing shipment. */
const TrackingEvent = model
  .define({ name: "TrackingEvent", tableName: "matkahuolto_tracking_event" }, {
    id: model.id({ prefix: "mhtev" }).primaryKey(),
    fulfillment_id: model.text(),
    shipment_number: model.text(),
    parcel_number: model.text().nullable(),
    /** Matkahuolto's event ID, or a hash of the event when it has none. */
    event_key: model.text(),
    code: model.text(),
    /** The status the code maps to, or null for codes that don't change it. */
    status: model.text().nullable(),
    occurred_at: model.dateTime(),
    place: model.text().nullable(),
    office_code: model.text().nullable(),
    stored_until: model.dateTime().nullable(),
    /** The event as received, without the recipient's name. */
    raw: model.json(),
  })
  .indexes([
    { on: ["shipment_number", "event_key"], unique: true },
    { on: ["fulfillment_id"] },
  ])

export default TrackingEvent
