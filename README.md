# @froze-labs/medusa-plugin-matkahuolto

Matkahuolto fulfillment plugin for Medusa.

> **Unofficial.** This plugin is not made, endorsed or supported by Matkahuolto. "Matkahuolto"
> is used only to describe which carrier the plugin works with.

## Features

✅ Available · 🚧 Next up · ⏳ Planned · ❓ Not documented by Matkahuolto

### Shipping methods

Booking any of these needs Matkahuolto's shipment booking API, which the plugin does not support
yet. Until then, the plugin offers a pickup-point parcel option at checkout and you book the
shipment in Matkahuolto's own service (see [Usage](#usage)).

| Shipping method | Status |
| --- | --- |
| Pickup-point parcel (Lähellä-paketti), with pickup-point search | ⏳ |
| Parcel to a delivery point (Jakopaketti) | ⏳ |
| Home delivery (Kotijakelu) | ⏳ |
| Express parcel (Pikapaketti) | ⏳ |
| XXS parcel and XXS letterbox delivery | ⏳ |
| Customer return (Asiakaspalautus) | ⏳ |
| International pickup-point and delivery parcels | ⏳ |

### Features

| Feature | Status |
| --- | --- |
| Configuration checked at startup, with readable errors | ✅ |
| Pickup-point search for the storefront checkout, by address or postal code | ✅ |
| Pickup-point filters (parcel lockers only, no outdoor lockers, ...) | ✅ |
| Chosen pickup point checked at checkout and saved on the order | ✅ |
| Pickup point shown on the order in the Medusa admin | ✅ |
| Parcel tracking: orders marked delivered automatically | 🚧 |
| Tracking events shown on the order in the Medusa admin | 🚧 |
| Tracking events for notification plugins (e.g. "ready to be collected") | 🚧 |
| Shipment booking from the Medusa admin | ⏳ |
| Labels as PDF (A5 or 100 × 150 mm) | ⏳ |
| Labels for many orders at once | ⏳ |
| Multi-parcel shipments | ⏳ |
| Return shipments with a label or an activation code | ⏳ |
| Additional services (fragile, large parcel, LQ, ...) | ⏳ |
| Pickup-point opening hours | ✅ |
| Cancelling a booked shipment | ⏳ |
| Shipping prices calculated by Matkahuolto | ❓ |

## Requirements

- Medusa 2.20 or later
- Node.js 20.19+ or 22.12+ (Medusa 2.23 itself needs Node 22.22+)
- A Matkahuolto API client ID and client secret.
- For tracking: a tracking username and password, which Matkahuolto creates on request. They
  are separate from the client ID and secret.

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

## Configuration

| Option | Required | Description |
| --- | --- | --- |
| `clientId` | Yes | Your Matkahuolto API client ID. |
| `clientSecret` | Yes | Your Matkahuolto API client secret. |
| `environment` | Yes | `"test"` or `"production"`: which Matkahuolto servers to use, the sandbox or the live API. There is no default, so live parcels are never booked by accident. |
| `tracking.username` | For tracking | Tracking service username from Matkahuolto. Leave `tracking` out to turn tracking off. |
| `tracking.password` | For tracking | Tracking service password from Matkahuolto. |

Medusa refuses to start if the options are invalid, with a message naming each problem, such as
`Matkahuolto plugin: invalid options: environment: required`. Messages never include option
values, so credentials do not end up in logs. Unknown options are rejected, so typos are caught.

## Usage

### Shipping option

In the Medusa admin, create a shipping option with the `matkahuolto_matkahuolto` provider and its
**Matkahuolto pickup-point parcel** fulfillment option. Set its price as a flat rate: the plugin
does not calculate prices.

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

### Storefront: save the customer's choice

Send the chosen pickup point's id when adding the shipping method to the cart:

```http
POST /store/carts/{cart_id}/shipping-methods
x-publishable-api-key: <your publishable key>
Content-Type: application/json

{ "option_id": "so_...", "data": { "pickup_point_id": "9001" } }
```

The plugin checks the id with Matkahuolto and saves the pickup point's name, address and opening
hours on the shipping method; other keys in `data` are dropped. An unknown id is rejected with `400`; if
Matkahuolto's search does not answer, the request fails with `500` and a message asking the customer
to try again. The admin shows the pickup point on the order page.

### Fulfilling orders

Creating a fulfillment records it in Medusa only: the plugin does not book the shipment with
Matkahuolto yet. Book it in Matkahuolto's own service, then add the tracking number to the
fulfillment in the Medusa admin when you mark it shipped. Cancelling a fulfillment does not
contact Matkahuolto either.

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
| `src/lib` | Options, the Matkahuolto API client (access tokens) and the pickup-point search |
| `src/api` | Store API routes: pickup-point search |
| `src/jobs` | Scheduled jobs (planned: tracking) |
| `src/workflows` | Workflows exported by the plugin |
| `src/admin` | Admin widgets: the order's pickup point and its opening hours |
| `src/modules`, `src/links`, `src/subscribers` | Data models, module links, event subscribers |
| `integration-tests` | Tests that run the Fulfillment Module against Postgres |

## Support

This plugin is made and maintained by [Froze](https://froze.fi). Feel free to ask for help,
report a bug or suggest a new feature: email support@froze.fi or
[open an issue](https://github.com/froze-labs/medusa-plugin-matkahuolto/issues).

## License

MIT © Froze Oy
