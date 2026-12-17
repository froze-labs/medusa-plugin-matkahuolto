import { model } from "@medusajs/framework/utils"

/**
 * What the plugin has already done for a shipment: the highest status announced, and why lookups
 * stopped, if they did. Which shipments are open is decided by Medusa's fulfillments, not here.
 */
const TrackingShipment = model
  .define({ name: "TrackingShipment", tableName: "matkahuolto_tracking_shipment" }, {
    id: model.id({ prefix: "mhtsh" }).primaryKey(),
    fulfillment_id: model.text(),
    shipment_number: model.text(),
    announced_status: model.text().nullable(),
    /** "order_canceled": the parcel was delivered but its order is cancelled, so it's left alone. */
    stopped_reason: model.text().nullable(),
  })
  .indexes([{ on: ["fulfillment_id"], unique: true }])

export default TrackingShipment
