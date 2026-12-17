import { defineLink } from "@medusajs/framework/utils"
import FulfillmentModule from "@medusajs/medusa/fulfillment"
import TrackingModule from "../modules/matkahuolto-tracking"

/**
 * A fulfillment's Matkahuolto tracking events, through the events' `fulfillment_id`. Read-only, so
 * it adds no table: `query.graph({ entity: "fulfillment", fields: ["matkahuolto_tracking_events.*"] })`.
 */
export default defineLink(
  { linkable: FulfillmentModule.linkable.fulfillment, field: "id" },
  { ...TrackingModule.linkable.matkahuoltoTrackingEvent.id, primaryKey: "fulfillment_id" },
  { readOnly: true, isList: true }
)
