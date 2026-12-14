---
"@froze-labs/medusa-plugin-matkahuolto": minor
---

Add pickup points: a store route to search Matkahuolto pickup points, a pickup-point parcel
fulfillment option that checks the customer's choice at checkout, and an admin widget showing the
order's pickup point and its opening hours. Uses Matkahuolto's v5 API with the client ID and
secret. Fulfillments are recorded in Medusa; shipments are booked in Matkahuolto's
own service for now.
