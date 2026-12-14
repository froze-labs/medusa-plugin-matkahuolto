import { MedusaError } from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions } from "../options"

const valid = { clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" }

function parseError(input: unknown): MedusaError {
  try {
    parseMatkahuoltoOptions(input)
  } catch (error) {
    return error as MedusaError
  }
  throw new Error("expected parseMatkahuoltoOptions to throw")
}

describe("parseMatkahuoltoOptions", () => {
  it("accepts the minimal options", () => {
    expect(parseMatkahuoltoOptions(valid)).toEqual(valid)
  })

  it("accepts tracking credentials", () => {
    const options = { ...valid, tracking: { username: "shop-user", password: "s3cret" } }
    expect(parseMatkahuoltoOptions(options)).toEqual(options)
  })

  it("accepts tracking set to undefined, as the README example does when it is not configured", () => {
    expect(parseMatkahuoltoOptions({ ...valid, tracking: undefined }).tracking).toBeUndefined()
  })

  it("rejects missing options as invalid data", () => {
    const error = parseError(undefined)
    expect(error).toBeInstanceOf(MedusaError)
    expect(error.type).toBe(MedusaError.Types.INVALID_DATA)
  })

  it("names a missing client ID and client secret", () => {
    const message = parseError({ environment: "test" }).message
    expect(message).toContain("clientId: required")
    expect(message).toContain("clientSecret: required")
  })

  it("rejects a blank client ID or client secret", () => {
    expect(parseError({ ...valid, clientId: "  " }).message).toContain("clientId: must not be empty")
    expect(parseError({ ...valid, clientSecret: "" }).message).toContain(
      "clientSecret: must not be empty"
    )
  })

  it("trims surrounding whitespace from the client credentials", () => {
    const options = parseMatkahuoltoOptions({
      ...valid,
      clientId: " fake-client-id\n",
      clientSecret: "fake-client-secret ",
    })
    expect(options.clientId).toBe("fake-client-id")
    expect(options.clientSecret).toBe("fake-client-secret")
  })

  it("reports a client secret of the wrong type without revealing it", () => {
    const message = parseError({ ...valid, clientSecret: 98765 }).message
    expect(message).toContain("clientSecret: must be a string")
    expect(message).not.toContain("98765")
  })

  it("names a missing environment", () => {
    expect(parseError({ clientId: "fake-client-id", clientSecret: "fake-client-secret" }).message).toContain(
      "environment: required"
    )
  })

  it("rejects an unknown environment", () => {
    expect(parseError({ ...valid, environment: "staging" }).message).toContain("environment")
  })

  it("rejects unknown keys so typos are caught", () => {
    expect(parseError({ ...valid, clientID: "x" }).message).toContain("clientID: unknown option")
  })

  it("names an empty tracking password without revealing credential values", () => {
    const message = parseError({
      ...valid,
      tracking: { username: "shop-user-xyz", password: "" },
    }).message

    expect(message).toContain("tracking.password")
    expect(message).not.toContain("shop-user-xyz")
    expect(message).not.toContain("fake-client-secret")
  })

  it("reports a wrongly typed option as the wrong type, not as missing", () => {
    const message = parseError({ ...valid, tracking: "shop-user:s3cret" }).message
    expect(message).toContain("tracking: must be an object")
    expect(message).not.toContain("required")
    expect(message).not.toContain("s3cret")
  })

  it("asks for an object when the options are not one", () => {
    expect(parseError("fake-client-id").message).toContain("options: must be an object")
  })

  it("starts error messages with the plugin name", () => {
    expect(parseError({}).message).toMatch(/^Matkahuolto plugin: invalid options/)
  })
})
