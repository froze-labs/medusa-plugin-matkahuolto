import { MedusaError } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import {
  getMatkahuoltoApi,
  MatkahuoltoRequestError,
  type ApiResponse,
  type MatkahuoltoApiClient,
} from "../matkahuolto-api"
import type { MatkahuoltoOptions } from "../options"
import { parsePickupPoints } from "./parse"
import type { PickupPoint, PickupPointFilter, PickupPointSearch } from "./types"

// How each filter is sent to Matkahuolto.
const filters: Record<PickupPointFilter, { officeType?: string; additionalFeatures?: string[] }> = {
  all: {},
  lockers: { officeType: "parcel-locker" },
  no_lockers: { officeType: "parcel-point" },
  no_outdoor_lockers: { additionalFeatures: ["outdoors-excluded"] },
}

// For an unknown postal code or address Matkahuolto answers HTTP 500 with a malformed body that
// contains one of these messages. Matched on the text, as nothing else tells the cases apart.
const UNKNOWN_ADDRESS = /Tuntematon postinumero|Osoitetta ei löytynyt/i

const MAX_CACHE_ENTRIES = 500

/** Matkahuolto's pickup-point search could not answer. Safe to show customers a generic message. */
export class PickupPointsUnavailableError extends Error {
  constructor() {
    super("Matkahuolto pickup-point search is unavailable")
    this.name = "PickupPointsUnavailableError"
  }
}

type Log = Pick<Logger, "error" | "warn">

export type PickupPointClientOptions = {
  api: Pick<MatkahuoltoApiClient, "get">
  logger?: Log
  cacheTtlMs?: number
}

export class PickupPointClient {
  private readonly api: Pick<MatkahuoltoApiClient, "get">
  private readonly logger?: Log
  private readonly cacheTtlMs: number
  private readonly cache = new Map<string, { expires: number; points: PickupPoint[] }>()

  constructor(options: PickupPointClientOptions) {
    this.api = options.api
    this.logger = options.logger
    this.cacheTtlMs = options.cacheTtlMs ?? 60 * 60 * 1_000
  }

  /** Nearest pickup points for an address, nearest first. Empty when nothing is found. */
  async search(search: PickupPointSearch): Promise<PickupPoint[]> {
    const key = cacheKey(search)
    const cached = this.cache.get(key)
    if (cached && cached.expires > Date.now()) {
      return cached.points
    }

    const filter = filters[search.filter ?? "all"]
    const features = [
      ...(filter.additionalFeatures ?? []),
      ...(search.dangerousGoods ? ["dangerous-goods"] : []),
      ...(search.limitedQuantity ? ["limited-quantity"] : []),
    ]
    const response = await this.get("/nearby-pickup-points", {
      streetName: search.streetAddress,
      postalCode: search.postalCode,
      city: search.city,
      country: search.countryCode,
      officeType: filter.officeType,
      additionalFeatures: features.length > 0 ? features : undefined,
      maxResults: search.limit,
      includeOpeningHours: true,
    })

    let points: PickupPoint[]
    if (response.status === 200) {
      points = this.read(response, true)
    } else if (response.status >= 500 && UNKNOWN_ADDRESS.test(response.body)) {
      points = []
    } else if (response.status === 400) {
      // Matkahuolto's details can repeat the customer's address, so only the status is logged.
      this.logger?.warn(`Matkahuolto rejected a pickup-point search: ${describe(response)}`)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Matkahuolto could not search pickup points with this address"
      )
    } else {
      throw this.unavailable(response)
    }

    this.remember(key, points)
    return points
  }

  /** One pickup point by its Matkahuolto id, or null if Matkahuolto does not know it. */
  async getById(id: string): Promise<PickupPoint | null> {
    // Matkahuolto's ids are numbers; anything else can't exist and must not reach the URL path.
    if (!/^\d{1,12}$/.test(id)) {
      return null
    }

    const response = await this.get(`/pickup-points/${id}`)
    if (response.status === 404 || response.status === 400) {
      return null
    }
    if (response.status !== 200) {
      throw this.unavailable(response)
    }
    return this.read(response, false).find((point) => point.id === id) ?? null
  }

  private async get(...args: Parameters<MatkahuoltoApiClient["get"]>): Promise<ApiResponse> {
    try {
      return await this.api.get(...args)
    } catch (error) {
      const reason =
        error instanceof MatkahuoltoRequestError ? error.message : "Matkahuolto request failed"
      this.logger?.error(`Matkahuolto pickup-point search failed: ${reason}`)
      throw new PickupPointsUnavailableError()
    }
  }

  private read(response: ApiResponse, expectList: boolean): PickupPoint[] {
    let reply: unknown
    try {
      reply = JSON.parse(response.body)
    } catch {
      reply = undefined
    }
    const valid = expectList ? Array.isArray(reply) : typeof reply === "object" && reply !== null
    if (!valid) {
      this.logger?.error("Matkahuolto pickup-point search returned an unexpected reply")
      throw new PickupPointsUnavailableError()
    }
    return parsePickupPoints(reply)
  }

  private unavailable(response: ApiResponse): PickupPointsUnavailableError {
    const hint =
      response.status === 401 || response.status === 403
        ? ": Matkahuolto refused the access token; check that the client ID may use pickup points"
        : ""
    this.logger?.error(`Matkahuolto pickup-point search failed: ${describe(response)}${hint}`)
    return new PickupPointsUnavailableError()
  }

  private remember(key: string, points: PickupPoint[]): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      // Drop the oldest entry; Map keeps insertion order.
      this.cache.delete(this.cache.keys().next().value!)
    }
    this.cache.set(key, { expires: Date.now() + this.cacheTtlMs, points })
  }
}

/** The HTTP status and, when Matkahuolto gives one, its correlation id for support requests. */
function describe(response: ApiResponse): string {
  let correlationId: unknown
  try {
    correlationId = JSON.parse(response.body)?.error?.correlationId
  } catch {
    // Not JSON.
  }
  return typeof correlationId === "string" && correlationId !== ""
    ? `HTTP ${response.status} (correlation id ${correlationId})`
    : `HTTP ${response.status}`
}

// Same search, same key: ignores letter case and surrounding spaces.
function cacheKey(search: PickupPointSearch): string {
  const entries = Object.entries(search)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => [name, typeof value === "string" ? value.trim().toUpperCase() : value])
    .sort(([a], [b]) => String(a).localeCompare(String(b)))
  return JSON.stringify(entries)
}

const shared = new Map<object, PickupPointClient>()

/**
 * The pickup-point client for the plugin's options. One per API client, so the provider and the
 * store route share the access token and the search cache.
 */
export function getPickupPointClient(options: MatkahuoltoOptions, logger?: Log): PickupPointClient {
  const api = getMatkahuoltoApi(options)
  let client = shared.get(api)
  if (!client) {
    client = new PickupPointClient({ api, logger })
    shared.set(api, client)
  }
  return client
}
