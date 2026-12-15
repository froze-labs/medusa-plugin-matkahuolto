---
"@froze-labs/medusa-plugin-matkahuolto": minor
---

Add Matkahuolto return parcels. A return shipping option with the new "Matkahuolto return parcel"
fulfillment option books a return parcel, paid by the shop, with an activation code and a label,
for every return created in the admin or the storefront. The order page shows each return parcel
with its code, label, "Book again" and "Cancel return parcel"; the plugin emits
`matkahuolto.return_booked`; and `GET /store/matkahuolto/returns/:id` gives the storefront a
return's code and label. The new `returns.allowCustomerReturns` option (default `false`) decides
whether customers may start Matkahuolto returns in the storefront.
