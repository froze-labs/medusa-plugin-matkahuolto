import { z } from "@medusajs/framework/zod"
import { MedusaError } from "@medusajs/framework/utils"

const nonEmpty = z.string().trim().min(1, "must not be empty")

const customerNumber = z
  .union([z.string(), z.number()])
  .refine((value) => typeof value === "string" || (Number.isInteger(value) && value >= 0), {
    message: "must be a non-negative whole number",
    abort: true,
  })
  .transform((value) => String(value).trim())
  .pipe(nonEmpty)

const countryCode = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/, "must be a two-letter country code")
  .transform((code) => code.toUpperCase())

/** Settings for booking shipments with Matkahuolto. Without them, nothing is booked. */
const bookingSchema = z.strictObject({
  /** Matkahuolto contract customer number. Booked shipments are billed to it. */
  customerNumber,
  /** The shop, as printed on labels as the sender. */
  sender: z.strictObject({
    name: nonEmpty,
    streetAddress: nonEmpty,
    postalCode: nonEmpty,
    city: nonEmpty,
    country: countryCode.default("FI"),
    phone: nonEmpty.optional(),
    email: z.email("must be an email address").optional(),
  }),
  /** The unit of product variant weights in this shop. Matkahuolto is sent kilograms. */
  weightUnit: z.enum(["g", "kg"]),
  /** Label paper: 10 × 15 cm or A5. */
  labelSize: z.enum(["PDF_10x15", "PDF_A5"]).default("PDF_10x15"),
})

const optionsSchema = z.strictObject({
  /** API client ID from Matkahuolto, exchanged with the secret for an access token. */
  clientId: nonEmpty,
  /** API client secret from Matkahuolto. Never logged or included in error messages. */
  clientSecret: nonEmpty,
  /** Which Matkahuolto servers to use. Required, so nobody books live parcels by accident. */
  environment: z.enum(["test", "production"]),
  /**
   * Credentials for the tracking service, created by Matkahuolto on request. For now these are
   * the user ID and password of its older XML tracking service; Matkahuolto plans to replace them.
   */
  tracking: z
    .strictObject({
      username: nonEmpty,
      password: nonEmpty,
    })
    .optional(),
  booking: bookingSchema.optional(),
  /** How customers return items through Matkahuolto. */
  returns: z
    .strictObject({
      /**
       * Whether customers may start Matkahuolto returns themselves in the storefront. Off by
       * default: every return parcel is billed to the shop.
       */
      allowCustomerReturns: z.boolean().default(false),
    })
    .optional(),
})

export type MatkahuoltoOptions = z.infer<typeof optionsSchema>
export type BookingOptions = NonNullable<MatkahuoltoOptions["booking"]>

/** Whether customers may start Matkahuolto returns in the storefront. */
export function customerReturnsAllowed(options: MatkahuoltoOptions): boolean {
  return options.returns?.allowCustomerReturns === true
}

/**
 * Validates the plugin's options. Throws a MedusaError (INVALID_DATA) that names every problem
 * but never includes option values, which may be secrets.
 */
export function parseMatkahuoltoOptions(input: unknown): MatkahuoltoOptions {
  const options = withoutMedusaSettings(input ?? {})
  const result = optionsSchema.safeParse(options)

  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => describeIssue(issue, options))
      .join("; ")
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Matkahuolto plugin: invalid options: ${problems}`
    )
  }

  return result.data
}

/**
 * Medusa hands the plugin's options object to each of the plugin's modules (the tracking module)
 * and adds its own `database` settings to it, in place. They aren't the merchant's options.
 */
function withoutMedusaSettings(input: unknown): unknown {
  if (!input || typeof input !== "object" || Array.isArray(input) || !("database" in input)) return input
  const { database: _database, ...rest } = input as Record<string, unknown>
  return rest
}

// What each option must be, for messages about a value of the wrong type.
const expectedTypes: Record<string, string> = {
  options: "an object",
  clientId: "a string",
  clientSecret: "a string",
  environment: "a string",
  tracking: "an object",
  "tracking.username": "a string",
  "tracking.password": "a string",
  booking: "an object",
  "booking.customerNumber": "a string or number",
  "booking.sender": "an object",
  "booking.sender.name": "a string",
  "booking.sender.streetAddress": "a string",
  "booking.sender.postalCode": "a string",
  "booking.sender.city": "a string",
  "booking.sender.country": "a string",
  "booking.sender.phone": "a string",
  "booking.sender.email": "a string",
  "booking.weightUnit": "a string",
  "booking.labelSize": "a string",
  returns: "an object",
  "returns.allowCustomerReturns": "a boolean",
}

function describeIssue(issue: z.core.$ZodIssue, input: unknown): string {
  if (issue.code === "unrecognized_keys") {
    return issue.keys.map((key) => `${pathOf([...issue.path, key])}: unknown option`).join("; ")
  }

  const path = pathOf(issue.path)
  if (issue.code === "invalid_type" || issue.code === "invalid_union") {
    // Zod does not report the input value, so look it up to tell "missing" from "wrong type".
    if (valueAt(input, issue.path) === undefined) {
      return `${path}: required`
    }
    return `${path}: must be ${expectedTypes[path] ?? "a valid value"}`
  }
  if (issue.code === "invalid_value") {
    if (valueAt(input, issue.path) === undefined) {
      return `${path}: required`
    }
    return `${path}: must be one of ${issue.values.map((v) => JSON.stringify(v)).join(", ")}`
  }
  if (issue.code === "too_small" && issue.origin === "string") {
    return `${path}: must not be empty`
  }
  if (issue.code === "custom" || issue.code === "invalid_format") {
    // Only our own refinements and formats produce these, and their messages contain no values.
    return `${path}: ${issue.message}`
  }
  return `${path}: invalid`
}

function valueAt(input: unknown, path: PropertyKey[]): unknown {
  let value = input
  for (const key of path) {
    if (value === null || typeof value !== "object") {
      return undefined
    }
    value = (value as Record<PropertyKey, unknown>)[key]
  }
  return value
}

function pathOf(path: PropertyKey[]): string {
  return path.length ? path.map(String).join(".") : "options"
}
