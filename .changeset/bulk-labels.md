---
"@froze-labs/medusa-plugin-matkahuolto": minor
---

Print many Matkahuolto labels at once. The new "Matkahuolto labels" admin page, under Orders,
lists the shipments booked in the last 30 days and downloads the ticked labels as one PDF, in
order-number order, up to 100 at a time. Downloaded labels are marked printed, and those not
printed yet start ticked. A line on the order list page shows how many labels aren't printed yet.
Adds `pdf-lib` as a dependency.
