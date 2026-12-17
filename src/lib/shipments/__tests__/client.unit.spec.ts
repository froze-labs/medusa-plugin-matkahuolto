import { MedusaError } from "@medusajs/framework/utils"
import { MatkahuoltoRequestError, type ApiResponse } from "../../matkahuolto-api"
import { ShipmentClient } from "../client"

const logger = { error: jest.fn(), warn: jest.fn(), info: jest.fn(), debug: jest.fn() }
const request = { shipments: [{ productCode: "80" }] } as any

// Matkahuolto's replies, as seen in its sandbox.
const booked = (): ApiResponse => ({
  status: 201,
  body: JSON.stringify({
    shipmentResponse: {
      correlationId: "c-1",
      shipmentSummary: { totalShipments: 1, successfulShipments: 1, failedShipments: 0 },
      shipments: [
        {
          shipmentNumber: "MH000000001FI",
          activationCode: null,
          requestStatus: { status: "SUCCESS", description: "" },
          parcels: [{ parcelNumber: "MH000000001FI" }],
        },
      ],
      pdfName: "MH000000001FI.pdf",
      shipmentPdf: "JVBERi0xLjQK",
    },
  }),
})
const refused = (description: string): ApiResponse => ({
  status: 400,
  body: JSON.stringify({
    error: {
      statusCode: 400,
      message: "Bad request",
      detail: JSON.stringify({
        correlationId: "c-2",
        shipments: [{ shipmentNumber: null, requestStatus: { status: "FAILED", description } }],
        shipmentPdf: null,
      }),
      correlationId: "c-2",
    },
  }),
})

function client(reply: ApiResponse | Error) {
  const answer = async () => {
    if (reply instanceof Error) throw reply
    return reply
  }
  const api = { post: jest.fn(answer), delete: jest.fn(answer) }
  return { api, client: new ShipmentClient({ api, logger: logger as any }) }
}

beforeEach(() => jest.clearAllMocks())

describe("ShipmentClient.book", () => {
  it("books the shipment and returns its numbers and label", async () => {
    const { api, client: c } = client(booked())

    await expect(c.book(request)).resolves.toEqual({
      shipmentNumber: "MH000000001FI",
      parcelNumbers: ["MH000000001FI"],
      activationCode: null,
      label: { fileName: "MH000000001FI.pdf", base64: "JVBERi0xLjQK" },
    })
    expect(api.post).toHaveBeenCalledWith("/shipments", request, { timeoutMs: 60_000 })
  })

  it("shows the merchant why Matkahuolto refused the shipment", async () => {
    const result = client(refused("Maximum product category weight limit exceeded.")).client.book(request)
    await expect(result).rejects.toBeInstanceOf(MedusaError)
    await expect(result).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      message: "Matkahuolto refused the shipment: Maximum product category weight limit exceeded.",
    })
  })

  it("reports other errors with Matkahuolto's correlation id and logs them", async () => {
    const result = client({
      status: 500,
      body: JSON.stringify({ error: { statusCode: 500, detail: "x", correlationId: "c-3" } }),
    }).client.book(request)
    await expect(result).rejects.toMatchObject({
      type: MedusaError.Types.UNEXPECTED_STATE,
      message: expect.stringContaining("correlation id c-3"),
    })
    expect(logger.error).toHaveBeenCalled()
  })

  it("warns that a booking without an answer may still have gone through", async () => {
    const result = client(new MatkahuoltoRequestError("Matkahuolto request failed: timeout")).client.book(request)
    await expect(result).rejects.toMatchObject({
      type: MedusaError.Types.UNEXPECTED_STATE,
      message: expect.stringMatching(/may have been booked.*check Matkahuolto's service/),
    })
  })

  it("treats a success reply without a shipment number as an error", async () => {
    const reply = booked()
    reply.body = reply.body.replace('"shipmentNumber":"MH000000001FI"', '"shipmentNumber":null')
    await expect(client(reply).client.book(request)).rejects.toMatchObject({
      type: MedusaError.Types.UNEXPECTED_STATE,
    })
  })

  it("books without a label when Matkahuolto returns none", async () => {
    const reply = booked()
    reply.body = reply.body.replace('"shipmentPdf":"JVBERi0xLjQK"', '"shipmentPdf":null')
    await expect(client(reply).client.book(request)).resolves.toMatchObject({ label: null })
  })

  it("returns the activation code Matkahuolto gives for a return parcel, as text", async () => {
    // The sandbox sends the code as a number.
    const reply = booked()
    reply.body = reply.body.replace('"activationCode":null', '"activationCode":1234567')
    await expect(client(reply).client.book(request)).resolves.toMatchObject({ activationCode: "1234567" })
  })
})

describe("ShipmentClient.cancel", () => {
  it("deletes the shipment", async () => {
    const { api, client: c } = client({ status: 204, body: "" })
    await c.cancel("MH000000001FI")
    expect(api.delete).toHaveBeenCalledWith("/shipments/MH000000001FI")
  })

  it("accepts a shipment Matkahuolto no longer has", async () => {
    await expect(client({ status: 404, body: "" }).client.cancel("MH000000001FI")).resolves.toBeUndefined()
  })

  it("refuses to cancel when Matkahuolto refuses, so Medusa keeps the fulfillment", async () => {
    const result = client({ status: 500, body: '{"error":{"correlationId":"c-4"}}' }).client.cancel("MH000000001FI")
    await expect(result).rejects.toMatchObject({
      type: MedusaError.Types.NOT_ALLOWED,
      message: expect.stringMatching(/MH000000001FI.*check it in Matkahuolto's service/),
    })
  })

  it("refuses to cancel when Matkahuolto can't be reached", async () => {
    await expect(
      client(new MatkahuoltoRequestError("Matkahuolto request failed: fetch failed")).client.cancel("MH1")
    ).rejects.toMatchObject({ type: MedusaError.Types.NOT_ALLOWED })
  })
})
