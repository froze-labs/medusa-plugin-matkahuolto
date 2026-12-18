# @froze-labs/medusa-plugin-matkahuolto

Matkahuolto fulfillment plugin for Medusa.

> **Unofficial.** This plugin is not made, endorsed or supported by Matkahuolto. "Matkahuolto"
> is used only to describe which carrier the plugin works with.

## Features

✅ Available · 🚧 Next up · ⏳ Planned · ❓ Not documented by Matkahuolto

### Shipping methods

The plugin books every parcel below with Matkahuolto when a fulfillment is created (see
[Booking shipments](#booking-shipments)), and return parcels when a return is created (see
[Returns](#returns)).

| Shipping method | Status |
| --- | --- |
| Pickup-point parcel (Lähellä-paketti), with pickup-point search | ✅ |
| Home delivery to the receiver's address (Kotijakelu) | ✅ |
| Business parcel to the receiver's address (Jakopaketti) | ✅ |
| Express parcel (Pikapaketti) | ❓ Not available through Matkahuolto's API |
| XXS parcel to a pickup point, and XXS letterbox delivery | ✅ |
| Return parcel from Finland (Asiakaspalautus) | ✅ |
| International pickup-point, business and home parcels (EU, no customs) | ✅ |
| International customer return | ✅ |

### Features

| Feature | Status |
| --- | --- |
| Configuration checked at startup, with readable errors | ✅ |
| Pickup-point search for the storefront checkout, by address or postal code | ✅ |
| Pickup-point filters (parcel lockers only, no outdoor lockers, ...) | ✅ |
| Chosen pickup point checked at checkout and saved on the order | ✅ |
| Pickup point shown on the order in the Medusa admin | ✅ |
| Parcel tracking: orders marked delivered automatically | ✅ ¹ |
| Tracking events shown on the order in the Medusa admin | ✅ ¹ |
| Tracking events for notification plugins (e.g. "ready to be collected") | ✅ ¹ |
| Shipment booking from the Medusa admin | ✅ |
| Labels as PDF (A5 or 100 × 150 mm) | ✅ |
| Labels for many orders at once | ✅ |
| Multi-parcel shipments | ✅ |
| Return shipments with a label or an activation code | ✅ |
| Additional services: handle with care, extended storage, age verification | ✅ |
| Dangerous goods and limited quantity (LQ) | ✅ |
| Pickup-point opening hours | ✅ |
| Cancelling a booked shipment | ✅ |
| Shipping prices calculated by Matkahuolto | ❓ |

¹ Built from Matkahuolto's API description and not yet verified against the live tracking
service. See [Tracking](#tracking).

## Requirements

- Medusa 2.20 or later
- Node.js 20.19+ or 22.12+ (Medusa 2.23 itself needs Node 22.22+)
- A Matkahuolto API client ID and client secret.
- For booking shipments:
  - your Matkahuolto customer number, which pays for the shipments;
  - a weight on every product variant you ship (see [Weights](#weights));
  - a File Module provider for the labels (see [Labels](#labels)).
- For tracking: a tracking username and password, which Matkahuolto creates on request. They
  are separate from the client ID and secret. For now these are the user ID and password of
  Matkahuolto's older XML tracking service, which the v5 tracking endpoint still accepts;
  Matkahuolto plans to replace them (see [Tracking](#tracking)).

## Installation

```bash
npm install @froze-labs/medusa-plugin-matkahuolto
```

Add the plugin and register its provider with the Fulfillment Module in `medusa-config.ts`. Give
both the same options: the plugin's API routes and jobs read one copy, the fulfillment provider
the other.

```ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "@froze-labs/medusa-plugin-matkahuolto",
      options: {
        clientId: process.env.MATKAHUOLTO_CLIENT_ID,
        clientSecret: process.env.MATKAHUOLTO_CLIENT_SECRET,
        environment: process.env.MATKAHUOLTO_ENVIRONMENT, // "test" or "production"
        // Optional: remove if you book shipments in Matkahuolto's own service.
        booking: {
          customerNumber: process.env.MATKAHUOLTO_CUSTOMER_NUMBER,
          sender: {
            name: "Example Shop Oy",
            streetAddress: "Example Street 1",
            postalCode: "00100",
            city: "Helsinki",
            phone: "+358 40 000 0000",
          },
          weightUnit: "g", // the unit of your product variants' weights
        },
        // Optional: let customers start Matkahuolto returns in the storefront.
        returns: {
          allowCustomerReturns: false,
        },
        // Optional: remove if you don't use tracking.
        tracking: {
          username: process.env.MATKAHUOLTO_TRACKING_USERNAME,
          password: process.env.MATKAHUOLTO_TRACKING_PASSWORD,
        },
      },
    },
  ],
  modules: [
    {
      resolve: "@medusajs/medusa/fulfillment",
      options: {
        providers: [
          // Keep Medusa's default manual provider if you use it.
          {
            resolve: "@medusajs/medusa/fulfillment-manual",
            id: "manual",
          },
          {
            resolve: "@froze-labs/medusa-plugin-matkahuolto/providers/matkahuolto",
            id: "matkahuolto",
            options: {
              clientId: process.env.MATKAHUOLTO_CLIENT_ID,
              clientSecret: process.env.MATKAHUOLTO_CLIENT_SECRET,
              environment: process.env.MATKAHUOLTO_ENVIRONMENT, // "test" or "production"
              // Optional: remove if you book shipments in Matkahuolto's own service.
              booking: {
                customerNumber: process.env.MATKAHUOLTO_CUSTOMER_NUMBER,
                sender: {
                  name: "Example Shop Oy",
                  streetAddress: "Example Street 1",
                  postalCode: "00100",
                  city: "Helsinki",
                  phone: "+358 40 000 0000",
                },
                weightUnit: "g", // the unit of your product variants' weights
              },
              // Optional: let customers start Matkahuolto returns in the storefront.
              returns: {
                allowCustomerReturns: false,
              },
              // Optional: remove if you don't use tracking.
              tracking: {
                username: process.env.MATKAHUOLTO_TRACKING_USERNAME,
                password: process.env.MATKAHUOLTO_TRACKING_PASSWORD,
              },
            },
          },
        ],
      },
    },
  ],
})
```

Medusa stores the provider as `matkahuolto_matkahuolto` (`<identifier>_<id>`). Enable it for a
stock location in the Medusa admin before creating shipping options with it.

Then run the database migrations, after installing and after every update. Tracking keeps its
events in tables of its own:

```bash
npx medusa db:migrate
```

## Configuration

| Option | Required | Description |
| --- | --- | --- |
| `clientId` | Yes | Your Matkahuolto API client ID. |
| `clientSecret` | Yes | Your Matkahuolto API client secret. |
| `environment` | Yes | `"test"` or `"production"`: which Matkahuolto servers to use, the sandbox or the live API. There is no default, so live parcels are never booked by accident. |
| `booking.customerNumber` | For booking | Your Matkahuolto customer number. Shipments are booked and paid for under it. Leave `booking` out to book shipments in Matkahuolto's own service instead. |
| `booking.sender.name` | For booking | Sender name printed on labels. |
| `booking.sender.streetAddress`, `.postalCode`, `.city` | For booking | Sender address. |
| `booking.sender.country` | No | Two-letter country code. Defaults to `FI`. |
| `booking.sender.phone`, `.email` | No | Sender contact details given to Matkahuolto. |
| `booking.weightUnit` | For booking | `"g"` or `"kg"`: the unit your product variants' weights are in. Medusa does not fix one. |
| `booking.labelSize` | No | `"PDF_10x15"` (100 × 150 mm, default) or `"PDF_A5"`. |
| `returns.allowCustomerReturns` | No | `true` lets customers start Matkahuolto returns themselves in the storefront. Defaults to `false`: storefront returns that use a Matkahuolto return parcel are refused, and only admin users create them. See [Returns](#returns). |
| `tracking.username` | For tracking | Tracking user ID from Matkahuolto (for now, the one for its older XML tracking service). Leave `tracking` out to turn tracking off. |
| `tracking.password` | For tracking | The password for that tracking user ID. |

Medusa refuses to start if the options are invalid, with a message naming each problem, such as
`Matkahuolto plugin: invalid options: environment: required`. Messages never include option
values, so credentials do not end up in logs. Unknown options are rejected, so typos are caught.

## Usage

### Shipping option

In the Medusa admin, create a shipping option with the `matkahuolto_matkahuolto` provider and one
of its fulfillment options. Set its price as a flat rate: the plugin does not calculate prices.

| Fulfillment option | Sends the parcel to | At checkout |
| --- | --- | --- |
| **Matkahuolto pickup-point parcel** | The pickup point the customer chose | The storefront sends the pickup point |
| **Matkahuolto home delivery** | The order's shipping address | Nothing extra |
| **Matkahuolto business parcel** | The order's shipping address, to its company when it has one | Nothing extra |
| **Matkahuolto XXS parcel** | The pickup point the customer chose | The storefront sends the pickup point |
| **Matkahuolto XXS letterbox parcel** | The letterbox at the order's shipping address | Nothing extra |
| **Matkahuolto international pickup-point parcel** | The pickup point the customer chose, abroad | The storefront sends the pickup point |
| **Matkahuolto international business parcel** | The shipping address abroad, to its company when it has one | Nothing extra |
| **Matkahuolto international home delivery** | The shipping address abroad | Nothing extra |

The domestic options book parcels to addresses in Finland, the international ones to addresses
abroad. Offer each in the matching service zones: Medusa decides which countries see which option.
Search pickup points abroad with the customer's address or `country_code` (see below).

Make one shipping option per method you offer.

For returns, create a return shipping option with the same provider and its **Matkahuolto return
parcel** fulfillment option (see [Returns](#returns)).

### Storefront: find pickup points

```http
GET /store/matkahuolto/pickup-points?postal_code=00100
x-publishable-api-key: <your publishable key>
```

| Query parameter | Description |
| --- | --- |
| `postal_code`, `street_address`, `city` | Where to search near. Give at least `postal_code`, `city` or `cart_id`. |
| `country_code` | Two-letter country code. Defaults to `FI`. |
| `cart_id` | Search near the cart's shipping address. Ignored if an address is given in `postal_code`, `street_address` or `city`. |
| `type` | `all` (default), `lockers` (parcel lockers only), `no_lockers` or `no_outdoor_lockers`. |
| `limit` | How many pickup points to return, 1–20. Defaults to 5. |
| `dangerous_goods` | `true` to return only pickup points that accept dangerous goods (VA). |
| `limited_quantity` | `true` to return only pickup points that accept limited quantities (LQ). |

The response lists the nearest pickup points first:

```json
{
  "pickup_points": [
    {
      "id": "9001",
      "name": "EXAMPLE SHOP",
      "type": "parcel_point",
      "address": { "street": "EXAMPLE STREET 1", "postal_code": "00100", "city": "HELSINKI", "country_code": "FI" },
      "coordinates": { "latitude": 60.17, "longitude": 24.94 },
      "distance_km": 0.4,
      "opening_hours": [
        { "day": "monday", "opens": "07:00", "closes": "21:00" },
        { "day": "saturday", "opens": "09:00", "closes": "18:00" }
      ]
    }
  ]
}
```

`type` is `parcel_point`, `parcel_locker` or `other`. `opening_hours` lists the days the pickup
point is open, with local times; days not listed are closed. It is `null` when Matkahuolto gives no
opening hours. An address Matkahuolto can't find returns an empty list. If Matkahuolto's search does not answer, the route
returns `503` with a message you can show to customers. Results are cached for an hour.

Send `dangerous_goods` or `limited_quantity` when the cart holds such products (see
[Dangerous goods](#dangerous-goods)). The storefront decides when: the booking doesn't check
whether the pickup point accepts them.

### Storefront: save the customer's choice

Send the chosen pickup point's id when adding the shipping method to the cart:

```http
POST /store/carts/{cart_id}/shipping-methods
x-publishable-api-key: <your publishable key>
Content-Type: application/json

{ "option_id": "so_...", "data": { "pickup_point_id": "9001" } }
```

The plugin checks the id with Matkahuolto and saves the pickup point's name, address and opening
hours on the shipping method; other keys in `data` are dropped. This applies to every option that
goes to a pickup point. The other options need no `data`: anything sent is dropped. An unknown id is rejected with `400`; if
Matkahuolto's search does not answer, the request fails with `500` and a message asking the customer
to try again. The admin shows the pickup point on the order page.

### Booking shipments

With the `booking` options set, creating a fulfillment for an order books its parcel with
Matkahuolto: a parcel for a pickup point to the pickup point the customer chose, and the others
to the order's shipping address. The sender is the one in the options; the receiver is the
order's shipping address, with the order's email. A business parcel is addressed
to the shipping address's company when it has one, otherwise to the person. The order's display id is
the sender's reference. The shipment number becomes the fulfillment's tracking number, and the
admin order page lists the order's shipments with a **Download label** button.

Each fulfillment is one parcel, weighing the sum of its items. Medusa refuses the fulfillment,
and nothing is booked, if:

- an item has no weight (see [Weights](#weights));
- a parcel for a pickup point has no Matkahuolto pickup point;
- a parcel for an address has a shipping address with no street address, postal code or city;
- a domestic option ships to an address outside Finland, or an international one to Finland;
- the pickup point is in another country than the shipping address;
- the parcel is over the product's weight limit: 1 kg for an XXS letterbox parcel, 30 kg for an
  XXS parcel;
- an international parcel needs age verification, which isn't available abroad;
- Matkahuolto refuses the shipment: the message says why, e.g. the parcel is too heavy.

If Matkahuolto does not answer the booking, the fulfillment is not created, but the shipment may
have been booked: check Matkahuolto's service before trying again.

Without `booking`, creating a fulfillment records it in Medusa only. Book the shipment in
Matkahuolto's own service and add its tracking number when you mark the fulfillment shipped.

#### Weights

Matkahuolto needs every parcel's weight. Medusa gives fulfillment providers the weight of each
item's **product variant** only: a weight set on the product itself is not used. Set a weight on
every variant you ship, in the unit given in `booking.weightUnit`. A fulfillment with an item
that has no variant weight is refused with a message naming the products, so it can be fixed
before anything is booked.

#### Labels

Matkahuolto returns the label once, with the booking. The plugin stores it as a private PDF with
Medusa's File Module and gives it to admin users through
`GET /admin/matkahuolto/fulfillments/:id/label`, which returns a download URL.

- Configure a File Module provider that keeps private files private, such as the S3 provider.
  Medusa's default local provider, meant for development, serves every file publicly under
  `/static`.
- The label is stored by a handler on Medusa's `createOrderFulfillmentWorkflow`
  `fulfillmentCreated` hook. Medusa allows one handler per hook, so your project can't add its
  own handler to that hook.
- Labels are stored for fulfillments created from an order, as in the Medusa admin.

##### Labels for many orders

The **Matkahuolto labels** page, under **Orders** in the admin sidebar, prints many labels at
once. It lists the Matkahuolto shipments booked in the last 30 days, newest first, with the order,
the customer, the shipment number and whether the label has been printed.

- **Not printed** (the default) shows the labels not printed yet; **All** shows every shipment.
- Labels not printed yet start ticked, up to 100, lowest order numbers first. Tick or untick any
  of them, then click
  **Download labels**: you get one PDF with each label on its own page, in order-number order,
  up to 100 labels at a time.
- The labels in the PDF are marked printed. A label downloaded from its order page is marked
  printed too. Printed labels can be printed again from **All**.
- On the order list page, a line says how many labels aren't printed yet, with a link to the
  page. Medusa shows it above the list in versions before 2.23. From 2.23, where admin users can
  arrange the page's sections, it starts below the list and can be moved.
- The combined PDF is sent straight to the browser and not stored.

The page uses two admin routes: `GET /admin/matkahuolto/labels?printed=false|all` lists the
shipments, and `POST /admin/matkahuolto/labels/print` with `{ "fulfillment_ids": [...] }` returns
the PDF.

#### Additional services

Matkahuolto can add services to a parcel. The plugin offers these:

| Service | Code |
| --- | --- |
| Handle with care | `EK` |
| Extended storage (7 days), pickup-point parcels only | `SP1` |
| Age verification (18+) | `IR18` |
| Age verification (20+) | `IR20` |

Set them in the Medusa admin:

- **On a shipping option:** the stock location page has a **Matkahuolto additional services**
  section with the location's Matkahuolto shipping options. Services ticked there are added to
  every parcel sent with that option.
- **On a product:** the product page has the same section. Services ticked there are added to
  every parcel that contains the product, e.g. an age check for age-restricted goods.

A parcel gets the services of its shipping option and of all its products. If it needs both age
checks, it gets only 20+. Extended storage is sent only with pickup-point parcels; on other
parcels it is left out, and the stock location page doesn't offer it for those shipping options.
International parcels get no additional services: handle with care is left out, and a parcel
that needs age verification is refused. Checkout can't see the products' services, so such an
order can still be placed; its order page says the parcel can't be booked with Matkahuolto. Ship
it another way or cancel the order, and keep age-restricted products away from international
options, e.g. with a separate shipping profile. On home delivery and business parcels the label shows the age check.

The services are worked out from the cart when the order is placed and saved on the order, so the
booking adds exactly the services the order was placed with. Later changes to the settings don't
affect orders already placed. When an order edit adds items, their products' services are added
to the order's; services the order already has are never removed. The order page shows the order's services, and each shipment's
booked services. An order whose services aren't saved, such as one placed before the plugin
offered them, can't be booked: the order page shows **Work out services**, which works them out
from the current settings.

The settings are saved in the shipping option's `data` and the product's `metadata`, under
`matkahuolto_services`.

#### Several parcels

An order packed in more than one box can go out as one shipment of 2–10 parcels. The order page's
Matkahuolto card shows **Ship in several parcels** when the order has items waiting to be
fulfilled. In the drawer, choose the items and quantities, the number of parcels, and each
parcel's weight and box size in centimetres. The weights start as an even split of the items'
weight; the box sizes give the shipment's volume, which Matkahuolto requires for several parcels.
**Create fulfillment and book** creates the fulfillment and books it: one shipment number, and one
label page per parcel.

Medusa's own **Create fulfillment** still books one parcel. XXS and XXS letterbox parcels are
always one parcel, so the drawer isn't offered for them. Dangerous goods can't go in several
parcels: fulfil them on their own with Medusa's **Create fulfillment**.

The drawer uses `POST /admin/matkahuolto/orders/:id/fulfillments`, which runs Medusa's
`createOrderFulfillmentWorkflow` with the parcels in `additional_data.matkahuolto_parcels`.

#### Dangerous goods

Products that are limited quantities (LQ) or dangerous goods (VA), such as perfumes or aerosols,
are booked with Matkahuolto's LQ or VA service and their hazard details. Set them on the product
page's **Matkahuolto dangerous goods** section: the type, UN number, ADR class, packing group,
description, optional technical name and additional classes, and the hazardous weight of one
unit. They're saved in the product's `metadata` under `matkahuolto_dangerous_goods`.

A fulfillment with such products gets the LQ and/or VA service and one hazard entry per product,
weighing the unit's hazardous weight times the quantity fulfilled. The booking is refused, with a
message on the order page, when:

- the parcel would hold more than 3 kinds of dangerous goods (Matkahuolto's limit per parcel):
  fulfil them in separate shipments;
- the shipment has several parcels;
- the parcel goes abroad;
- a product's details are incomplete, e.g. after editing the metadata by hand.

The details are read from the products right before each booking, so a correction applies to
open orders too. The order page lists the order's dangerous goods as they were when the order was
placed or last fulfilled. Fulfillments created in the admin, with Medusa's **Create fulfillment**
or **Ship in several parcels**, read the products' details automatically. Custom code that runs
Medusa's fulfillment workflow itself must first call
`refreshOrderDangerousGoods(orderId, { query, orders })` from
`@froze-labs/medusa-plugin-matkahuolto/lib/shipments/order-dangerous-goods`, with Medusa's query
and the Order Module service. Booking is refused unless that was done in the last 15 minutes, so
an order is never booked from out-of-date details.

#### Cancelling

Cancelling a fulfillment in Medusa deletes the shipment in Matkahuolto. If Matkahuolto does not
delete it, for example because the parcel is already on its way, the cancel is refused and the
fulfillment stays as it is. A shipment deleted in Matkahuolto's own service first can't be
deleted again, so its fulfillment can't be cancelled in Medusa either.

### Returns

With the `booking` options set, the plugin books a Matkahuolto return parcel for every return that
uses a return shipping option with the **Matkahuolto return parcel** fulfillment option, whether an
admin user creates the return or the customer does in the storefront. The customer sends the
parcel, from the order's shipping address; the shop receives it, at the return's stock location,
and pays for it under `booking.customerNumber`. The parcel weighs the returned items, so they need
variant weights as for [booking shipments](#weights).

A customer whose shipping address is outside Finland sends an international return parcel; the
plugin chooses it from the address, so there is nothing to set up.

Each return parcel comes with an **activation code** and a **label**. The customer either gives
the code at a Matkahuolto point, which prints the label there, or prints the label themselves.

The parcel is booked a moment after the return is created, by a subscriber to Medusa's
`order.return_requested` event: Medusa gives the fulfillment provider no customer details when it
creates the return, so the plugin can't book it any earlier.

#### On the order page

The admin order page has a **Matkahuolto returns** section listing each return parcel with its
state, activation code and shipment number, and:

- **Download label**;
- **Book again**, when the booking failed, e.g. because Matkahuolto couldn't be reached (the
  reason is shown), or when a parcel is still waiting to be booked two minutes after the return
  was created;
- **Cancel return parcel**, which deletes the booking in Matkahuolto. Medusa only lets you cancel
  a return once its parcel is cancelled.

#### Telling the customer

When a return parcel is booked, the plugin emits `matkahuolto.return_booked`:

```ts
{
  order_id: string
  return_id: string
  fulfillment_id: string
  shipment_number: string
  activation_code: string | null
}
```

Subscribe to it to email the customer the code with your notification provider. The event has no
label link, because label links expire and the label shows the customer's address. Link to your
storefront's return page instead, which can fetch a fresh one.

#### In the storefront

`GET /store/matkahuolto/returns/:id` gives a return's parcel, for the storefront to show right
after the customer submits the return:

```json
{
  "return_id": "ret_...",
  "status": "booked",
  "activation_code": "1234567",
  "shipment_number": "MH...",
  "label_url": "https://..."
}
```

`status` is `pending` while the parcel is being booked (usually a second or two: poll until it
changes), `booked`, `failed` (tell the customer to contact the shop; the reason is shown in the
admin only), `not_supported` or `not_booked` (the return was recorded while `booking` wasn't set).
`label_url` is a short-lived link. Returns without a Matkahuolto parcel answer `404`.

As with Medusa's own `POST /store/returns`, knowing the return's id is the only access check. If
your storefront needs more, add your own middleware on the route.

#### Customer returns on or off

`returns.allowCustomerReturns` decides whether customers may start Matkahuolto returns in the
storefront. When it is `false` (the default), `POST /store/returns` with a Matkahuolto return
parcel option is refused with `400` (type `not_allowed`) and the message "This shop doesn't accept returns through
Matkahuolto in the storefront. Please contact the shop.". Admin users can always create returns.
Also make the return shipping option unavailable in the store, so customers don't see an option
they can't use.

When it is `true`, the plugin checks a storefront return before Medusa creates it, and refuses it
with a message if the parcel couldn't be booked: an item without a weight, or an order without a
complete shipping address.

Without the `booking` options, returns that use a Matkahuolto return parcel are recorded in Medusa
only (`not_booked`). Book them in Matkahuolto's own service.

### Tracking

With the `tracking` option set, a scheduled job asks Matkahuolto every 30 minutes for the events
of each outgoing shipment booked in the last 60 days that isn't delivered or cancelled in Medusa.
New events are stored, and:

- The fulfillment is marked delivered once **every** parcel of the shipment has been collected or
  delivered. A parcel that has only reached the pickup point doesn't count.
- Each time a shipment's status rises, the plugin emits an event (below).
- A parcel returned to the sender, a cancelled delivery or a failed delivery is recorded and
  announced, but nothing on the order changes: what to do next is your call.

The job never marks fulfillments shipped: in Medusa that can email the customer, so it stays your
choice. Return parcels aren't tracked yet.

#### Tracking credentials

Tracking doesn't use the client ID and secret. Matkahuolto's tracking endpoint takes a user ID and
password, sent as HTTP Basic authentication, and for now these are the credentials of its older
XML tracking service: ask Matkahuolto for them and put them in `tracking.username` and
`tracking.password`. Matkahuolto has said it will update this sign-in in future; the plugin will
follow when it does, so check the changelog when you update.

#### On the order page

The **Matkahuolto tracking** panel shows each shipment's status and its events, newest first.
**Check now** asks Matkahuolto straight away instead of waiting for the job.

#### Events for notifications

| Event | When |
| --- | --- |
| `matkahuolto.shipment_registered` | Matkahuolto has the shipment's details |
| `matkahuolto.shipment_in_transit` | The parcels are on their way |
| `matkahuolto.shipment_ready_for_pickup` | Every parcel can be collected from the pickup point |
| `matkahuolto.shipment_delivered` | Every parcel has been collected or delivered |
| `matkahuolto.shipment_delivery_failed` | A delivery failed and a parcel was taken to the branch office |
| `matkahuolto.shipment_returned` | A parcel wasn't collected and goes back to the sender |
| `matkahuolto.shipment_cancelled` | The delivery was cancelled |

Each is emitted at most once per shipment, and never for a status lower than one already
announced: a late scan doesn't send "in transit" again after "ready for pickup". The data:

```ts
{
  order_id: string
  fulfillment_id: string
  shipment_number: string
  status: string // e.g. "ready_for_pickup"
  code: string // Matkahuolto's event code
  occurred_at: string // ISO time of the event
  parcel_count: number
  place?: string // the pickup point, for ready_for_pickup
  stored_until?: string // last day to collect, for ready_for_pickup, when Matkahuolto gives it
}
```

For example, to tell the customer their parcel can be collected:

```ts
// src/subscribers/parcel-ready.ts
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"

export default async function parcelReady({
  event: { data },
  container,
}: SubscriberArgs<{ order_id: string; place?: string; stored_until?: string }>) {
  // Look up the order and send the email with your notification provider.
}

export const config: SubscriberConfig = { event: "matkahuolto.shipment_ready_for_pickup" }
```

The events are stored in the plugin's own tables. A read-only link makes a fulfillment's events
available to `query.graph` as `tracking_events`.

## Known limitations

Booking and labels:

- Express parcels (Pikapaketti) are not among the products Matkahuolto's API books.
- International parcels go only where no customs declaration is needed, in practice the EU:
  Matkahuolto's API doesn't take customs details.
- Parcels to Sweden are carried by Bring: their shipment numbers are Bring's, the label is about
  102 × 192 mm whatever `labelSize` says, and Matkahuolto's tracking page may not find them.
- Only weights are checked. XXS parcels must also fit 3 × 25 × 40 cm, which the plugin can't check.
- The XXS letterbox limit is 1 kg, as in most of Matkahuolto's pages and the sandbox; one price
  list says 2 kg.
- Matkahuolto charges extra when the shop chooses an XXS parcel's pickup point, which the plugin
  does with the customer's choice.
- Which parcel a shipping method books is saved on it at checkout, or when the order's services
  are worked out. A parcel for an address added outside the storefront's cart flow is booked once
  its services are worked out (see [Additional services](#additional-services)).
- Medusa's **Create fulfillment** books one parcel, weighing the sum of its items. Several parcels
  are booked from **Ship in several parcels**, at most 10 per shipment.
- The shipment volume sent with several parcels is taken to be in cubic metres. Matkahuolto
  doesn't document the unit; the sandbox refuses large values, such as 50, as too large.
- For a shipment of several parcels, Matkahuolto's reply names only the first parcel's number,
  so the fulfillment records only that one.
- Dangerous goods are booked only within Finland, and one parcel per shipment.
- A shipment deleted in Matkahuolto's own service can't be deleted again, so its fulfillment can't
  be cancelled in Medusa. Cancel fulfillments in Medusa rather than in Matkahuolto's service.
- If Matkahuolto does not answer a booking, the fulfillment is not created, but the shipment may
  still have been booked. Check Matkahuolto's service before trying again, so it isn't booked twice.
- Matkahuolto returns the label only once, in its reply to the booking, and has no way to fetch it
  again. If the stored file is lost, cancel the fulfillment and create a new one.
- Labels are stored only for fulfillments created from an order, as in the Medusa admin.
- The plugin uses the handler slot of Medusa's `createOrderFulfillmentWorkflow`
  `fulfillmentCreated` hook, so your project can't add its own handler to that hook.
- With Medusa's default local File Module provider, labels are served publicly under `/static`.
  Use a provider that keeps private files private, such as S3, in production.
- The **Matkahuolto labels** page lists shipments booked in the last 30 days. Download older
  labels from their order page.
- A label counts as printed once it has been downloaded, by any admin user. If a download fails
  on the way, print the labels again from **All**. If a label can't be marked printed, the PDF is
  still given and the server logs which label it was; it stays under **Not printed**.

Returns:

- Claims and exchanges don't book Matkahuolto return parcels. Their returns show "Claims and
  exchanges can't book a Matkahuolto return parcel yet" on the order page; book those in
  Matkahuolto's own service.
- Return parcels get no additional services.
- If booking a return parcel fails, the return still exists without one: the order page shows why
  and offers **Book again**. Storefront returns are checked first for missing weights and
  addresses, so those failures reach the customer before the return is created.
- The plugin locks each return parcel while booking it, so it isn't booked twice. If Medusa's
  server and worker run as separate processes, configure a shared Locking Module provider, such as
  Redis or Postgres: Medusa's default in-memory one locks within one process only.
- A return can't be cancelled in Medusa while its parcel is booked: cancel the parcel first, on
  the order page.
- `GET /store/matkahuolto/returns/:id` is protected only by the return's id, as Medusa's own
  `POST /store/returns` is by the order's id.

Additional services:

- Delivery services, such as handing over personally, and the outdoor locker exclusion are not
  offered: they don't suit pickup-point parcels. Dangerous goods (VA) and limited quantity (LQ)
  are set per product, as described under [Dangerous goods](#dangerous-goods).
- An order's services are saved a moment after it is placed. A fulfillment created before that,
  or for an order whose services couldn't be saved, is refused until **Work out services** is used
  on the order page. That uses the settings at that moment, not when the order was placed.
- Services for items added in an order edit are added a moment after the edit is confirmed. A
  fulfillment created in that moment, or after adding them failed (logged as an error), is booked
  without them. Check the order page's services before fulfilling an edited order.
- Services are worked out for the whole order: each parcel gets the services of all the order's
  products, even ones shipped in another parcel or with another provider, plus its own shipping
  option's.

Checkout and pickup points:

- Shipping prices are not calculated by the plugin: give the shipping option a flat rate. The
  Medusa admin still offers the "Calculated" price type for the provider; don't choose it.
- Medusa's store API does not return a shipping method's data on the cart, so the cart does not
  show the saved pickup point. A storefront that shows the customer's choice at checkout has to
  keep it itself, e.g. from the search result.
- An address Matkahuolto can't find is recognised by the wording of Matkahuolto's error message,
  because its API answers such searches with a server error. If Matkahuolto changes the wording,
  those searches return `503` instead of an empty list.
- Shipping methods added outside the storefront's cart flow, such as on draft orders, don't go
  through the pickup-point check, so pickup-point parcels added that way have no pickup point and
  can't be booked.

Seen in Matkahuolto's test environment (the sandbox), and not yet confirmed in production:

- The `no_lockers` filter also returns parcel lockers. The plugin sends the filter as Matkahuolto
  documents it.
- Some pickup points are not printed on the label, though the shipment is booked to them.
- An unknown pickup-point id is accepted in a booking without an error. The plugin checks the id
  at checkout, so this only matters if the pickup point closes after the order.
- Bookings of pickup-point parcels are accepted with delivery services too, so acceptance doesn't
  show which services apply to pickup-point parcels.
- Age verification is accepted but not printed on a pickup-point parcel's label, so it is not
  confirmed how the pickup point is told to check the customer's age. Home delivery and business
  parcel labels print it.
- Home delivery and business parcels are accepted without the receiver's phone number, and with
  extended storage; the plugin sends extended storage only with pickup-point parcels.
- LQ and VA are accepted on every parcel in Finland, and LQ on an international home parcel is
  refused, so the plugin books dangerous goods in Finland only.
- The booking doesn't check that a pickup point accepts dangerous goods, as the saved pickup point
  doesn't say; use the `dangerous_goods` and `limited_quantity` search filters at checkout.

Tracking:

- Tracking hasn't been verified against real tracking events yet: the sandbox accepts the
  tracking sign-in but has returned no events, even for shipments booked there. Event times
  without a time zone are read as Finnish time.
- Tracking signs in with Matkahuolto's older XML tracking credentials, which Matkahuolto plans to
  replace. The options may change when it does.
- Return parcels aren't tracked.
- Parcels to Sweden may have no events, as Bring carries them.
- The fulfillment's tracking link stays empty.
- If several Medusa workers run the job at the same moment, a status can be announced twice.
- Shipments booked more than 60 days ago are no longer looked up.

## Local development

```bash
npm install
npm run build   # compile to .medusa/server
npm run lint
```

To try the plugin in your own Medusa app, publish it to the local
[yalc](https://github.com/wclr/yalc) store and add it to the app:

```bash
# in this repository
npx medusa plugin:publish
npm run dev     # medusa plugin:develop: rebuilds and republishes on change

# in your Medusa app
npx medusa plugin:add @froze-labs/medusa-plugin-matkahuolto
```

Then register the provider in the app's `medusa-config.ts` as shown above.

### Tests

```bash
npm run typecheck          # TypeScript, including tests
npm run test:unit
npm run build              # the checks below use the built package
npm run check:exports      # the provider path merchants use resolves
npm run test:integration   # needs a running Postgres
```

The integration tests create and drop a database named `medusa-plugin-matkahuolto-integration`.
Connection settings default to `.env.test` (`DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`);
exported variables override them.

### Releases

Versions and changelogs are managed with [Changesets](https://github.com/changesets/changesets).
Add a changeset with `npx changeset` in any pull request that changes the published package.

## Repository layout

| Path | Contents |
| --- | --- |
| `src/providers/matkahuolto` | The fulfillment provider (`identifier: "matkahuolto"`) |
| `src/lib` | Options, the Matkahuolto API client (access tokens), the pickup-point search, shipment and return booking (several parcels, dangerous goods), combining labels into one PDF, the tracking client and sync |
| `src/api` | Store API routes (pickup-point search, return parcels), admin API routes (label download, printing many labels, services, returns, multi-parcel fulfillments, tracking), the storefront returns check and the dangerous-goods refresh before Medusa's fulfillments |
| `src/jobs` | The tracking job |
| `src/workflows` | Workflows and the workflow hook that stores labels |
| `src/admin` | Admin widgets: the order's pickup point, opening hours, services, dangerous goods, shipments, tracking, return parcels and the multi-parcel drawer; additional services and dangerous goods on products, additional services on stock locations; the unprinted-labels line above the order list. Admin page: **Matkahuolto labels** |
| `src/subscribers` | Saves a new order's additional services and dangerous goods; books return parcels |
| `src/modules`, `src/links` | The tracking module (events and announced statuses) and its read-only link to fulfillments |
| `integration-tests` | Tests that run the Fulfillment Module and the tracking module against Postgres |

## Support

This plugin is made and maintained by [Froze](https://froze.fi). Feel free to ask for help,
report a bug or suggest a new feature: email support@froze.fi or
[open an issue](https://github.com/froze-labs/medusa-plugin-matkahuolto/issues).

## License

MIT © Froze Oy
