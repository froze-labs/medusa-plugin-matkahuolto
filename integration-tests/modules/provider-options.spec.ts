import path from "path"
import { moduleProviderLoader } from "@medusajs/framework/modules-sdk"
import { createMedusaContainer } from "@medusajs/framework/utils"

const providerPath = path.dirname(
  require.resolve("@froze-labs/medusa-plugin-matkahuolto/providers/matkahuolto")
)

function loadProvider(options: Record<string, unknown>) {
  return moduleProviderLoader({
    container: createMedusaContainer(),
    providers: [{ resolve: providerPath, id: "matkahuolto", options }],
    registerServiceFn: async () => {},
  })
}

describe("Matkahuolto provider options at startup", () => {
  it("makes Medusa's provider loader fail on invalid options, without leaking values", async () => {
    const loading = loadProvider({ clientId: "fake-client-id", clientSecret: "SECRET999" })

    await expect(loading).rejects.toThrow("Matkahuolto plugin: invalid options: environment: required")
    await expect(loading).rejects.not.toThrow("SECRET999")
  })

  it("loads with valid options", async () => {
    await expect(
      loadProvider({ clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" })
    ).resolves.not.toThrow()
  })
})
