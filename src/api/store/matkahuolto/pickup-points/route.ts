import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { z } from "@medusajs/framework/zod"
import { getPluginOptions } from "../../../../lib/plugin-options"
import {
  getPickupPointClient,
  PickupPointsUnavailableError,
  type PickupPointClient,
} from "../../../../lib/pickup-points/client"

const querySchema = z
  .object({
    postal_code: z.string().trim().min(1).optional(),
    street_address: z.string().trim().min(1).optional(),
    city: z.string().trim().min(1).optional(),
    country_code: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/, "must be a two-letter country code")
      .transform((code) => code.toUpperCase())
      .optional(),
    cart_id: z.string().trim().min(1).optional(),
    type: z.enum(["all", "lockers", "no_lockers", "no_outdoor_lockers"]).default("all"),
    limit: z.coerce.number().int().min(1).max(20).default(5),
    dangerous_goods: z.enum(["true", "false"]).optional(),
    limited_quantity: z.enum(["true", "false"]).optional(),
  })
  .refine((query) => query.postal_code || query.city || query.cart_id, {
    message: "give postal_code, city or cart_id",
    path: ["postal_code"],
  })

type Address = {
  address_1?: string | null
  postal_code?: string | null
  city?: string | null
  country_code?: string | null
}

type Client = Pick<PickupPointClient, "search">

function parseQuery(query: unknown) {
  const result = querySchema.safeParse(query)
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Invalid query: ${problems.join("; ")}`)
  }
  return result.data
}

async function cartAddress(req: MedusaRequest, cartId: string): Promise<Address> {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "cart",
    fields: [
      "id",
      "shipping_address.address_1",
      "shipping_address.postal_code",
      "shipping_address.city",
      "shipping_address.country_code",
    ],
    filters: { id: cartId },
  })
  const cart = data[0] as { shipping_address?: Address | null } | undefined
  if (!cart) {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, `Cart ${cartId} was not found`)
  }
  const address = cart.shipping_address ?? {}
  if (!address.postal_code && !address.city) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The cart's shipping address has no postal code or city"
    )
  }
  return address
}

export function createGetPickupPointsHandler(getClient: (req: MedusaRequest) => Client) {
  return async (req: MedusaRequest, res: MedusaResponse) => {
    const query = parseQuery(req.query)
    // An address in the query replaces the cart's address as a whole: mixing the two could
    // search for one town's postal code with another town's street.
    const hasQueryAddress = Boolean(query.postal_code || query.street_address || query.city)
    const address: Address =
      query.cart_id && !hasQueryAddress
        ? await cartAddress(req, query.cart_id)
        : { address_1: query.street_address, postal_code: query.postal_code, city: query.city }

    try {
      const points = await getClient(req).search({
        postalCode: address.postal_code ?? undefined,
        streetAddress: address.address_1 ?? undefined,
        city: address.city ?? undefined,
        countryCode: query.country_code ?? address.country_code?.toUpperCase() ?? "FI",
        filter: query.type,
        ...(query.dangerous_goods === "true" ? { dangerousGoods: true } : {}),
        ...(query.limited_quantity === "true" ? { limitedQuantity: true } : {}),
        limit: query.limit,
      })
      res.json({ pickup_points: points })
    } catch (error) {
      if (error instanceof PickupPointsUnavailableError) {
        res.status(503).json({ message: "Pickup points are unavailable right now. Please try again later." })
        return
      }
      throw error
    }
  }
}

function getClient(req: MedusaRequest): Client {
  return getPickupPointClient(
    getPluginOptions(req.scope),
    req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  )
}

export const GET = createGetPickupPointsHandler(getClient)
