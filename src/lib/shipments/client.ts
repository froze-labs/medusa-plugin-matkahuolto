import { MedusaError } from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import { MatkahuoltoRequestError, type ApiResponse, type MatkahuoltoApiClient } from "../matkahuolto-api"
import type { ShipmentRequest } from "./request"

// Booking can take a while, and giving up early risks a shipment that is booked but unknown here.
const BOOKING_TIMEOUT_MS = 60_000

export type BookedShipment = {
  shipmentNumber: string
  parcelNumbers: string[]
  /**
   * For a return parcel, the code the customer gives at a Matkahuolto point instead of a printed
   * label. Null when Matkahuolto gave none.
   */
  activationCode: string | null
  /** The label PDF, base64-encoded. Matkahuolto returns it only once, with the booking. */
  label: { fileName: string; base64: string } | null
}

type Log = Pick<Logger, "error" | "warn">

export class ShipmentClient {
  private readonly api: Pick<MatkahuoltoApiClient, "post" | "delete">
  private readonly logger?: Log

  constructor(options: { api: Pick<MatkahuoltoApiClient, "post" | "delete">; logger?: Log }) {
    this.api = options.api
    this.logger = options.logger
  }

  /** Books one shipment. Errors are MedusaErrors with a message for the merchant. */
  async book(request: ShipmentRequest): Promise<BookedShipment> {
    let response: ApiResponse
    try {
      response = await this.api.post("/shipments", request, { timeoutMs: BOOKING_TIMEOUT_MS })
    } catch (error) {
      const reason = error instanceof MatkahuoltoRequestError ? error.message : "request failed"
      this.logger?.error(`Matkahuolto shipment booking failed: ${reason}`)
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `Matkahuolto did not answer the booking (${reason}). The shipment may have been booked: ` +
          "check Matkahuolto's service before trying again."
      )
    }

    const reply = readReply(response)
    const shipment = reply.shipments?.[0]
    const status = shipment?.requestStatus?.status

    if (status === "FAILED") {
      // Matkahuolto's own reason, such as a weight limit: the merchant can act on it.
      const description = shipment?.requestStatus?.description?.trim() || "no reason given"
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Matkahuolto refused the shipment: ${description}`
      )
    }
    if ((response.status === 201 || response.status === 200) && status === "SUCCESS" && shipment?.shipmentNumber) {
      return {
        shipmentNumber: shipment.shipmentNumber,
        parcelNumbers: (shipment.parcels ?? []).map((parcel) => parcel.parcelNumber).filter(isText),
        activationCode:
          typeof shipment.activationCode === "number" || isText(shipment.activationCode)
            ? String(shipment.activationCode)
            : null,
        label: isText(reply.shipmentPdf)
          ? { fileName: reply.pdfName || `${shipment.shipmentNumber}.pdf`, base64: reply.shipmentPdf }
          : null,
      }
    }

    const where = describe(response, reply.correlationId)
    this.logger?.error(`Matkahuolto shipment booking failed: ${where}`)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `Matkahuolto could not book the shipment (${where}). Check Matkahuolto's service before trying again.`
    )
  }

  /**
   * Deletes a booked shipment. Refuses when Matkahuolto does, so Medusa never shows a parcel that
   * is still on its way as cancelled.
   */
  async cancel(shipmentNumber: string): Promise<void> {
    let response: ApiResponse
    try {
      response = await this.api.delete(`/shipments/${encodeURIComponent(shipmentNumber)}`)
    } catch (error) {
      const reason = error instanceof MatkahuoltoRequestError ? error.message : "request failed"
      throw notCancelled(shipmentNumber, reason)
    }
    if (response.status === 204 || response.status === 200 || response.status === 404) {
      return
    }
    const where = describe(response, readReply(response).correlationId)
    this.logger?.warn(`Matkahuolto refused to delete shipment ${shipmentNumber}: ${where}`)
    throw notCancelled(shipmentNumber, where)
  }
}

function notCancelled(shipmentNumber: string, reason: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `Matkahuolto did not cancel shipment ${shipmentNumber} (${reason}). It may already be on its ` +
      "way or deleted: check it in Matkahuolto's service."
  )
}

type Reply = {
  correlationId?: string
  shipments?: {
    shipmentNumber?: string | null
    activationCode?: string | number | null
    requestStatus?: { status?: string; description?: string }
    parcels?: { parcelNumber?: string }[]
  }[]
  pdfName?: string | null
  shipmentPdf?: string | null
}

/**
 * Matkahuolto wraps a successful booking in `shipmentResponse`, and a refused one as a JSON string
 * in `error.detail`. Anything else reads as an empty reply.
 */
function readReply(response: ApiResponse): Reply {
  const body = parse(response.body)
  if (!isRecord(body)) return {}
  if (isRecord(body.shipmentResponse)) return body.shipmentResponse as Reply
  if (isRecord(body.error)) {
    const detail = typeof body.error.detail === "string" ? parse(body.error.detail) : undefined
    const correlationId = typeof body.error.correlationId === "string" ? body.error.correlationId : undefined
    return isRecord(detail) ? { correlationId, ...(detail as Reply) } : { correlationId }
  }
  return body as Reply
}

function describe(response: ApiResponse, correlationId?: string): string {
  return correlationId ? `HTTP ${response.status}, correlation id ${correlationId}` : `HTTP ${response.status}`
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value !== ""
}
