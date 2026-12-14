---
"@froze-labs/medusa-plugin-matkahuolto": minor
---

Book pickup-point parcels with Matkahuolto. With the new optional `booking` options (customer
number, sender, weight unit, label size), creating a fulfillment books the shipment and stores its
label as a private file through the File Module; the admin order page lists the shipments with a
label download. Cancelling the fulfillment deletes the shipment in Matkahuolto. Fulfillments with
items that have no variant weight are refused, naming the products.
