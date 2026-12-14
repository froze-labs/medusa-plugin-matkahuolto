# @froze-labs/medusa-plugin-matkahuolto

Matkahuolto fulfillment plugin for Medusa.

> **Unofficial.** This plugin is not made, endorsed or supported by Matkahuolto. "Matkahuolto"
> is used only to describe which carrier the plugin works with.

## Features

✅ Available · 🚧 Next up · ⏳ Planned · ❓ Not documented by Matkahuolto

### Shipping methods

Booking any of these needs Matkahuolto's shipment booking API, which the plugin does not support
yet.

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
| Pickup-point search for the storefront checkout, by address or postal code | 🚧 |
| Pickup-point filters (parcel lockers only, no outdoor lockers, ...) | 🚧 |
| Chosen pickup point checked at checkout and saved on the order | 🚧 |
| Pickup point shown on the order in the Medusa admin | 🚧 |
| Parcel tracking: orders marked delivered automatically | 🚧 |
| Tracking events shown on the order in the Medusa admin | 🚧 |
| Tracking events for notification plugins (e.g. "ready to be collected") | 🚧 |
| Shipment booking from the Medusa admin | ⏳ |
| Labels as PDF (A5 or 100 × 150 mm) | ⏳ |
| Labels for many orders at once | ⏳ |
| Multi-parcel shipments | ⏳ |
| Return shipments with a label or an activation code | ⏳ |
| Additional services (fragile, large parcel, LQ, ...) | ⏳ |
| Pickup-point opening hours | ⏳ |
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
| `src/api` | Store and admin API routes (planned: pickup points) |
| `src/jobs` | Scheduled jobs (planned: pickup-point sync, tracking) |
| `src/workflows` | Workflows exported by the plugin |
| `src/admin` | Admin widgets and pages |
| `src/modules`, `src/links`, `src/subscribers` | Data models, module links, event subscribers |
| `integration-tests` | Tests that run the Fulfillment Module against Postgres |

## Support

This plugin is made and maintained by [Froze](https://froze.fi). Feel free to ask for help,
report a bug or suggest a new feature: email support@froze.fi or
[open an issue](https://github.com/froze-labs/medusa-plugin-matkahuolto/issues).

## License

MIT © Froze Oy
