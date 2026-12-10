import { getPluginOptions, PLUGIN_NAME } from "../plugin-options"

const container = (plugins: unknown[]) => ({
  resolve: (key: string) => {
    if (key !== "configModule") throw new Error(`unexpected ${key}`)
    return { plugins }
  },
})

describe("getPluginOptions", () => {
  it("reads and validates the plugin's options from medusa-config", () => {
    const options = getPluginOptions(
      container([
        "some-other-plugin",
        { resolve: PLUGIN_NAME, options: { customerNumber: 1234567, environment: "test" } },
      ])
    )
    expect(options).toEqual({ customerNumber: "1234567", environment: "test" })
  })

  it("explains when the plugin is not registered with options", () => {
    expect(() => getPluginOptions(container([PLUGIN_NAME]))).toThrow(/invalid options/)
    expect(() => getPluginOptions(container([]))).toThrow(/not registered in medusa-config/)
  })
})
