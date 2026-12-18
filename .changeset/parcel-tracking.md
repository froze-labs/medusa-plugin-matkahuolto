---
"@froze-labs/medusa-plugin-matkahuolto": minor
---

Track outgoing Matkahuolto shipments. With the `tracking` option set, a job looks up the events of
open shipments every 30 minutes and stores them in the plugin's own tables (run
`npx medusa db:migrate`). A fulfillment is marked delivered once every parcel has been collected,
the order page shows each shipment's status and events with a "Check now" button, and each status
change emits a `matkahuolto.shipment_<status>` event for notification plugins. Not yet verified
against the live tracking service.
