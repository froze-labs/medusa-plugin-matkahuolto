import { createHash } from "crypto"
import { MedusaError } from "@medusajs/framework/utils"
import { MatkahuoltoRequestError, matkahuoltoBaseUrl } from "../matkahuolto-api"
import type { MatkahuoltoOptions } from "../options"

/** Matkahuolto's tracking endpoint takes at most this many shipment or parcel numbers per call. */
export const TRACKING_BATCH_SIZE = 10

/** Matkahuolto refused the tracking username and password. */
export class TrackingAuthError extends MatkahuoltoRequestError {
  constructor(status: number) {
    super(
      `Matkahuolto refused the tracking username and password (HTTP ${status}): check the plugin's ` +
        "tracking options"
    )
    this.name = "TrackingAuthError"
  }
}

/** A tracking event as the plugin keeps it. */
export type ParsedTrackingEvent = {
  /**
   * The parcel number and Matkahuolto's event ID (`<parcel>|<id>`), as the ID's uniqueness across
   * parcels isn't documented; or a hash of the event when it has no ID.
   */
  eventKey: string
  shipmentNumber: string | null
  parcelNumber: string | null
  code: string
  occurredAt: Date
  place: string | null
  officeCode: string | null
  storedUntil: Date | null
  /** The event as received, without the recipient's name. */
  raw: Record<string, unknown>
}

type Logger = { warn(message: string): void }

export type MatkahuoltoTrackingClientOptions = {
  environment: MatkahuoltoOptions["environment"]
  username: string
  password: string
  fetch?: typeof fetch
  timeoutMs?: number
  logger?: Logger
}

/** Looks up tracking events with the tracking service's own username and password. */
export class MatkahuoltoTrackingClient {
  private readonly baseUrl: string
  private readonly authorization: string
  private readonly fetch: typeof fetch
  private readonly timeoutMs: number
  private readonly logger?: Logger

  constructor(options: MatkahuoltoTrackingClientOptions) {
    this.baseUrl = matkahuoltoBaseUrl(options.environment)
    this.authorization = `Basic ${Buffer.from(`${options.username}:${options.password}`).toString("base64")}`
    this.fetch = options.fetch ?? globalThis.fetch
    this.timeoutMs = options.timeoutMs ?? 10_000
    this.logger = options.logger
  }

  /** The events of up to {@link TRACKING_BATCH_SIZE} shipment or parcel numbers. */
  async track(numbers: string[]): Promise<ParsedTrackingEvent[]> {
    if (numbers.length === 0 || numbers.length > TRACKING_BATCH_SIZE) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `Tracking looks up 1 to ${TRACKING_BATCH_SIZE} numbers at a time, not ${numbers.length}`)
    }

    const url = `${this.baseUrl}/tracking?${new URLSearchParams({ ids: numbers.join(",") })}`
    let status: number
    let body: string
    try {
      const response = await this.fetch(url, {
        method: "GET",
        headers: { Accept: "application/json", Authorization: this.authorization },
        signal: AbortSignal.timeout(this.timeoutMs),
      })
      status = response.status
      body = await response.text()
    } catch (error) {
      // Fetch errors describe the failure, not the request headers.
      const reason = error instanceof Error ? error.message : String(error)
      throw new MatkahuoltoRequestError(`Matkahuolto tracking request failed: ${reason}`)
    }

    if (status === 401 || status === 403) throw new TrackingAuthError(status)
    if (status !== 200) throw new MatkahuoltoRequestError(`Matkahuolto tracking request failed (HTTP ${status})`)

    let reply: unknown
    try {
      reply = JSON.parse(body)
    } catch {
      throw new MatkahuoltoRequestError("Matkahuolto tracking reply was not JSON")
    }
    // Only an events list, even an empty one, means "these are the events": anything else is a
    // reply we don't understand, not "no events yet".
    if (!Array.isArray((reply as { events?: unknown } | null)?.events)) {
      throw new MatkahuoltoRequestError("Matkahuolto tracking reply had no events list")
    }
    logReplyErrors(reply, this.logger)
    return parseTrackingEvents(reply, this.logger)
  }
}

/**
 * A 200 reply also carries an `errors` list (seen in the sandbox, not in the spec), presumably
 * for numbers it couldn't look up. The events still count, so the errors are only logged.
 */
function logReplyErrors(reply: unknown, logger?: Logger): void {
  const errors = (reply as { errors?: unknown }).errors
  if (!Array.isArray(errors) || errors.length === 0) return
  const described = errors.map((error) => {
    const { errorCode, errorText } = (error ?? {}) as Record<string, unknown>
    return [text(errorCode), text(errorText)].filter(Boolean).join(" ") || "(no details)"
  })
  logger?.warn(`Matkahuolto tracking reply listed errors: ${described.join("; ")}`)
}

/**
 * Reads a tracking reply. Matkahuolto's spec describes events in two shapes (typed IDs and times,
 * or everything as strings), so either is accepted. Events without a code or a readable time are
 * skipped.
 */
export function parseTrackingEvents(body: unknown, logger?: Logger): ParsedTrackingEvent[] {
  const events = (body as { events?: unknown } | null)?.events
  if (!Array.isArray(events)) return []

  const parsed: ParsedTrackingEvent[] = []
  for (const item of events) {
    if (!item || typeof item !== "object") continue
    const { signature: _signature, ...raw } = item as Record<string, unknown>

    const code = text(raw.eventCode)
    const occurredAt = time(raw.eventTime)
    const shipmentNumber = text(raw.shipmentNumber)
    if (!code || !occurredAt) {
      logger?.warn(
        `Matkahuolto: skipped a tracking event of shipment ${shipmentNumber ?? "(unknown)"} without a code or readable time`
      )
      continue
    }

    const parcelNumber = text(raw.parcelNumber)
    const id = typeof raw.eventId === "number" ? String(raw.eventId) : text(raw.eventId)
    parsed.push({
      eventKey:
        (id !== null ? `${parcelNumber ?? ""}|${id}` : null) ??
        createHash("sha256")
          .update([shipmentNumber, parcelNumber, code, occurredAt.toISOString()].join("|"))
          .digest("hex")
          .slice(0, 16),
      shipmentNumber,
      parcelNumber,
      code,
      occurredAt,
      place: text(raw.eventPlace),
      officeCode: text(raw.officeCode),
      storedUntil: time(raw.storedUntil),
      raw,
    })
  }
  return parsed
}

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value)
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null
}

const NAIVE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/

/** Epoch seconds, an ISO time with an offset, or a time without one read as Finnish local time. */
function time(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) return new Date(value * 1000)
  if (typeof value !== "string" || value.trim() === "") return null
  const trimmed = value.trim()

  const naive = NAIVE.exec(trimmed)
  if (naive) {
    const [, y, mo, d, h, mi, s = "0", frac = "0"] = naive
    const asUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, Math.round(Number(`0.${frac}`) * 1000))
    // The offset at the naive time read as UTC, then once more at the corrected instant.
    let instant = asUtc - helsinkiOffsetMs(asUtc)
    instant = asUtc - helsinkiOffsetMs(instant)
    return new Date(instant)
  }

  const parsed = Date.parse(trimmed)
  return Number.isNaN(parsed) ? null : new Date(parsed)
}

const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Helsinki", timeZoneName: "longOffset" })

function helsinkiOffsetMs(instant: number): number {
  const name = offsetFormat.formatToParts(new Date(instant)).find((p) => p.type === "timeZoneName")?.value ?? ""
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name)
  if (!match) return 0
  const minutes = Number(match[2]) * 60 + Number(match[3])
  return (match[1] === "-" ? -minutes : minutes) * 60 * 1000
}
