# @froze-labs/medusa-plugin-matkahuolto

Matkahuolto fulfillment plugin for [Medusa](https://medusajs.com) 2.

> **Unofficial.** This plugin is not made, endorsed or supported by Matkahuolto. "Matkahuolto"
> is used only to describe which carrier the plugin works with.

## Status

Under development. The plugin currently registers a Matkahuolto fulfillment provider in Medusa,
but it has no carrier features yet: it offers no shipping options and refuses to book shipments.
Do not use it in production.

Planned: pickup-point search for the storefront, shipment booking and labels, tracking, returns
and an admin UI.

## Requirements

- Medusa 2.20 or later
- Node.js 20.19+ or 22.12+ (Medusa 2.23 itself needs Node 22.22+)

## Installation

```bash
npm install @froze-labs/medusa-plugin-matkahuolto
```

Add the plugin and register its provider with the Fulfillment Module in `medusa-config.ts`:

```ts
module.exports = defineConfig({
  // ...
  plugins: [
    {
      resolve: "@froze-labs/medusa-plugin-matkahuolto",
      options: {},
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
            options: {},
          },
        ],
      },
    },
  ],
})
```

Medusa stores the provider as `matkahuolto_matkahuolto` (`<identifier>_<id>`). Enable it for a
stock location in the Medusa admin before creating shipping options with it.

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

## License

[MIT](LICENSE) © Froze Oy
