import { MedusaError } from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions } from "../options"

const valid = { customerNumber: "1234567", environment: "test" }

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

  it("accepts a numeric customer number and stores it as a string", () => {
    expect(parseMatkahuoltoOptions({ ...valid, customerNumber: 1234567 }).customerNumber).toBe(
      "1234567"
    )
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

  it("names a missing customer number", () => {
    expect(parseError({ environment: "test" }).message).toContain("customerNumber")
  })

  it("rejects a blank customer number", () => {
    expect(parseError({ ...valid, customerNumber: "  " }).message).toContain("customerNumber")
  })

  it("names a missing environment", () => {
    expect(parseError({ customerNumber: "1234567" }).message).toContain("environment: required")
  })

  it("rejects an unknown environment", () => {
    expect(parseError({ ...valid, environment: "staging" }).message).toContain("environment")
  })

  it("rejects unknown keys so typos are caught", () => {
    expect(parseError({ ...valid, customerNumer: "1" }).message).toContain("customerNumer")
  })

  it("names an empty tracking password without revealing credential values", () => {
    const message = parseError({
      ...valid,
      tracking: { username: "shop-user-xyz", password: "" },
    }).message

    expect(message).toContain("tracking.password")
    expect(message).not.toContain("shop-user-xyz")
    expect(message).not.toContain("1234567")
  })

  it("reports a wrongly typed option as the wrong type, not as missing", () => {
    const message = parseError({ ...valid, tracking: "shop-user:s3cret" }).message
    expect(message).toContain("tracking: must be an object")
    expect(message).not.toContain("required")
    expect(message).not.toContain("s3cret")
  })

  it("reports a customer number of the wrong type", () => {
    expect(parseError({ ...valid, customerNumber: true }).message).toContain(
      "customerNumber: must be a string or number"
    )
  })

  it("rejects a negative or fractional customer number", () => {
    for (const customerNumber of [-5, 1.5]) {
      expect(parseError({ ...valid, customerNumber }).message).toContain(
        "customerNumber: must be a non-negative whole number"
      )
    }
  })

  it("asks for an object when the options are not one", () => {
    expect(parseError("1234567").message).toContain("options: must be an object")
  })

  it("starts error messages with the plugin name", () => {
    expect(parseError({}).message).toMatch(/^Matkahuolto plugin: invalid options/)
  })
})
