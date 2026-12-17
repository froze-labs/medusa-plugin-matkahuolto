import { MedusaError } from "@medusajs/framework/utils"
import { customerReturnsAllowed, parseMatkahuoltoOptions } from "../options"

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

  it("ignores the database settings Medusa adds to the options it hands to the plugin's modules", () => {
    // Medusa gives the plugin's options object to the tracking module and adds `database` to it.
    const shared = { ...valid, database: { clientUrl: "postgres://example", debug: false } }
    expect(parseMatkahuoltoOptions(shared)).toEqual(valid)
  })

  it("still rejects other unknown options", () => {
    expect(() => parseMatkahuoltoOptions({ ...valid, databse: {} })).toThrow("databse: unknown option")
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

  describe("booking", () => {
    const sender = {
      name: "Testikauppa Oy",
      streetAddress: "Testikatu 1",
      postalCode: "00990",
      city: "Esimerkkilä",
    }
    const booking = { customerNumber: "1234567", sender, weightUnit: "g" }

    it("is optional, so pickup points work without it", () => {
      expect(parseMatkahuoltoOptions(valid).booking).toBeUndefined()
    })

    it("fills in the defaults", () => {
      expect(parseMatkahuoltoOptions({ ...valid, booking }).booking).toEqual({
        customerNumber: "1234567",
        sender: { ...sender, country: "FI" },
        weightUnit: "g",
        labelSize: "PDF_10x15",
      })
    })

    it("accepts a numeric customer number, contact details, a country and an A5 label", () => {
      const parsed = parseMatkahuoltoOptions({
        ...valid,
        booking: {
          ...booking,
          customerNumber: 1234567,
          sender: { ...sender, country: "se", phone: "+358 40 000 0000", email: "shop@example.com" },
          weightUnit: "kg",
          labelSize: "PDF_A5",
        },
      }).booking
      expect(parsed).toMatchObject({
        customerNumber: "1234567",
        sender: { country: "SE", phone: "+358 40 000 0000", email: "shop@example.com" },
        weightUnit: "kg",
        labelSize: "PDF_A5",
      })
    })

    it("names every missing booking option", () => {
      const message = parseError({ ...valid, booking: { sender: {} } }).message
      for (const path of [
        "booking.customerNumber: required",
        "booking.weightUnit: required",
        "booking.sender.name: required",
        "booking.sender.streetAddress: required",
        "booking.sender.postalCode: required",
        "booking.sender.city: required",
      ]) {
        expect(message).toContain(path)
      }
    })

    it("rejects invalid values without revealing them", () => {
      const message = parseError({
        ...valid,
        booking: {
          ...booking,
          customerNumber: -7654321,
          sender: { ...sender, country: "Suomi", email: "not-an-email-9876" },
          weightUnit: "lb",
          labelSize: "ZPL_10x15",
        },
      }).message
      expect(message).toContain("booking.customerNumber: must be a non-negative whole number")
      expect(message).toContain("booking.sender.country: must be a two-letter country code")
      expect(message).toContain("booking.sender.email: must be an email address")
      expect(message).toContain('booking.weightUnit: must be one of "g", "kg"')
      expect(message).toContain('booking.labelSize: must be one of "PDF_10x15", "PDF_A5"')
      expect(message).not.toContain("7654321")
      expect(message).not.toContain("9876")
    })

    it("rejects unknown booking options", () => {
      expect(parseError({ ...valid, booking: { ...booking, payer: "x" } }).message).toContain(
        "booking.payer: unknown option"
      )
    })
  })

  describe("returns", () => {
    it("is optional, and customers can't start returns when it is left out", () => {
      expect(parseMatkahuoltoOptions(valid).returns).toBeUndefined()
      expect(customerReturnsAllowed(parseMatkahuoltoOptions(valid))).toBe(false)
    })

    it("lets customers start returns when allowCustomerReturns is true", () => {
      const options = parseMatkahuoltoOptions({ ...valid, returns: { allowCustomerReturns: true } })
      expect(options.returns).toEqual({ allowCustomerReturns: true })
      expect(customerReturnsAllowed(options)).toBe(true)
    })

    it("defaults allowCustomerReturns to false", () => {
      expect(parseMatkahuoltoOptions({ ...valid, returns: {} }).returns).toEqual({ allowCustomerReturns: false })
    })

    it("rejects unknown return options and a wrongly typed allowCustomerReturns", () => {
      expect(parseError({ ...valid, returns: { foo: 1 } }).message).toContain("returns.foo: unknown option")
      expect(parseError({ ...valid, returns: { allowCustomerReturns: "yes" } }).message).toContain(
        "returns.allowCustomerReturns: must be a boolean"
      )
    })
  })

  it("starts error messages with the plugin name", () => {
    expect(parseError({}).message).toMatch(/^Matkahuolto plugin: invalid options/)
  })
})
