import path from "path"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { Modules } from "@medusajs/framework/utils"
import type { IFulfillmentModuleService } from "@medusajs/framework/types"
import { TEST_DB_NAME } from "../database"

jest.setTimeout(60 * 1000)

moduleIntegrationTestRunner<IFulfillmentModuleService>({
  moduleName: Modules.FULFILLMENT,
  dbName: TEST_DB_NAME,
  // Point at the installed Fulfillment Module so the runner creates its tables.
  resolve: path.dirname(require.resolve("@medusajs/fulfillment")),
  moduleOptions: {
    providers: [
      {
        // The built package, as merchants load it: run `npm run build` first.
        resolve: path.dirname(
          require.resolve("@froze-labs/medusa-plugin-matkahuolto/providers/matkahuolto")
        ),
        id: "matkahuolto",
        options: { clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" },
      },
    ],
  },
  testSuite: ({ service }) => {
    describe("Matkahuolto provider registration", () => {
      it("is registered in the Fulfillment Module as matkahuolto_matkahuolto", async () => {
        const providers = await service.listFulfillmentProviders()

        expect(providers).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ id: "matkahuolto_matkahuolto", is_enabled: true }),
          ])
        )
      })
    })
  },
})
