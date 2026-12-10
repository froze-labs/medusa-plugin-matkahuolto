import { MedusaError } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import type { PickupPoint, PickupPointSearch } from "./types"
import { buildSearchRequest, parseSearchResponse, type SearchResponse } from "./xml"

// Matkahuolto's pickup-point search has no test server: every environment uses production.
const SEARCH_URL = "https://extservices.matkahuolto.fi/noutopistehaku/public/v2/searchoffices"

const ERROR_LOGIN_FAILED = 1001
const ERROR_POSTAL_CODE_OR_CITY_MISSING = 1002
const ERROR_ADDRESS_NOT_FOUND = 1003
const ERROR_OFFICES_NOT_FOUND = 1004

const MAX_CACHE_ENTRIES = 500

/** Matkahuolto's pickup-point search could not answer. Safe to show customers a generic message. */
export class PickupPointsUnavailableError extends Error {
  constructor() {
    super("Matkahuolto pickup-point search is unavailable")
    this.name = "PickupPointsUnavailableError"
  }
}

export type PickupPointClientOptions = {
  customerNumber: string
  logger?: Pick<Logger, "error">
  fetch?: typeof fetch
  timeoutMs?: number
  cacheTtlMs?: number
}

export class PickupPointClient {
  private readonly customerNumber: string
  private readonly logger?: Pick<Logger, "error">
  private readonly fetch: typeof fetch
  private readonly timeoutMs: number
  private readonly cacheTtlMs: number
  private readonly cache = new Map<string, { expires: number; points: PickupPoint[] }>()

  constructor(options: PickupPointClientOptions) {
    this.customerNumber = options.customerNumber
    this.logger = options.logger
    this.fetch = options.fetch ?? globalThis.fetch
    this.timeoutMs = options.timeoutMs ?? 5_000
    this.cacheTtlMs = options.cacheTtlMs ?? 60 * 60 * 1_000
  }

  /** Nearest pickup points for an address, nearest first. Empty when nothing is found. */
  async search(search: PickupPointSearch): Promise<PickupPoint[]> {
    return this.request(search)
  }

  /** One pickup point by its Matkahuolto id, or null if Matkahuolto does not know it. */
  async getById(id: string): Promise<PickupPoint | null> {
    const points = await this.request({ id })
    return points.find((point) => point.id === id) ?? null
  }

  private async request(request: PickupPointSearch | { id: string }): Promise<PickupPoint[]> {
    const key = JSON.stringify(request, Object.keys(request).sort())
    const cached = this.cache.get(key)
    if (cached && cached.expires > Date.now()) {
      return cached.points
    }

    const response = await this.send(buildSearchRequest(this.customerNumber, request))
    const points = this.handle(response)
    this.remember(key, points)
    return points
  }

  private async send(xml: string): Promise<SearchResponse> {
    let text: string
    try {
      const response = await this.fetch(SEARCH_URL, {
        method: "POST",
        headers: { "Content-Type": "application/xml" },
        body: Buffer.from(xml, "latin1"),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }
      text = await response.text()
      return parseSearchResponse(text)
    } catch (error) {
      this.logger?.error(
        `Matkahuolto pickup-point search failed: ${error instanceof Error ? error.message : String(error)}`
      )
      throw new PickupPointsUnavailableError()
    }
  }

  private handle(response: SearchResponse): PickupPoint[] {
    if ("points" in response) {
      return response.points
    }

    switch (response.errorCode) {
      case ERROR_ADDRESS_NOT_FOUND:
      case ERROR_OFFICES_NOT_FOUND:
        return []
      case ERROR_POSTAL_CODE_OR_CITY_MISSING:
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Matkahuolto pickup-point search needs a postal code or a city"
        )
      case ERROR_LOGIN_FAILED:
        this.logger?.error(
          "Matkahuolto pickup-point search refused the login: check the plugin's customerNumber " +
            "option and that Matkahuolto has enabled it for the pickup-point search"
        )
        throw new PickupPointsUnavailableError()
      default:
        this.logger?.error(`Matkahuolto pickup-point search returned error ${response.errorCode}`)
        throw new PickupPointsUnavailableError()
    }
  }

  private remember(key: string, points: PickupPoint[]): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      // Drop the oldest entry; Map keeps insertion order.
      this.cache.delete(this.cache.keys().next().value!)
    }
    this.cache.set(key, { expires: Date.now() + this.cacheTtlMs, points })
  }
}
