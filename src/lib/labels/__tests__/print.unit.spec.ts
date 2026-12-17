import { MedusaError } from "@medusajs/framework/utils"
import { PDFDocument } from "pdf-lib"
import { printLabels } from "../print"

function fulfillment(id: string, displayId: number, booked: Record<string, unknown> = {}) {
  return {
    id,
    provider_id: "matkahuolto_matkahuolto",
    created_at: "2026-12-17T09:00:00.000Z",
    canceled_at: null,
    data: { other: "kept", matkahuolto: { shipment_number: `MH${displayId}`, label_file_id: `file_${id}`, ...booked } },
    order: { id: `order_${displayId}`, display_id: displayId, shipping_address: null },
  }
}

async function onePagePdf(width: number) {
  const doc = await PDFDocument.create()
  doc.addPage([width, 400])
  return Buffer.from(await doc.save())
}

function deps(fulfillments: Record<string, unknown>[], files: Record<string, Buffer | Error> = {}) {
  const graph = jest.fn().mockResolvedValue({ data: fulfillments })
  const getAsBuffer = jest.fn(async (id: string) => {
    const file = files[id]
    if (file instanceof Error) throw file
    if (!file) throw new Error(`no file ${id}`)
    return file
  })
  const updateFulfillment = jest.fn().mockResolvedValue({})
  return {
    deps: { query: { graph }, files: { getAsBuffer }, fulfillments: { updateFulfillment }, now: () => new Date("2026-12-17T12:00:00.000Z") },
    graph,
    getAsBuffer,
    updateFulfillment,
  }
}

describe("printLabels", () => {
  it("combines the labels in order-number order and marks them printed", async () => {
    const b = fulfillment("ful_b", 1044)
    const a = fulfillment("ful_a", 1043)
    const { deps: d, graph, getAsBuffer, updateFulfillment } = deps([b, a], { file_ful_a: await onePagePdf(201), file_ful_b: await onePagePdf(202) })

    const combined = await PDFDocument.load(await printLabels(["ful_b", "ful_a", "ful_b"], d as any))

    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "fulfillment", filters: { id: ["ful_b", "ful_a"] } }))
    expect(getAsBuffer.mock.calls.map(([id]) => id)).toEqual(["file_ful_a", "file_ful_b"])
    expect(combined.getPages().map((page) => Math.round(page.getWidth()))).toEqual([201, 202])
    // Medusa merges data on update: only the new key is written, so nothing else is overwritten.
    expect(updateFulfillment).toHaveBeenCalledWith("ful_a", {
      data: { matkahuolto: { label_printed_at: "2026-12-17T12:00:00.000Z" } },
    })
    expect(updateFulfillment).toHaveBeenCalledTimes(2)
  })

  it.each([
    ["unknown", [] as Record<string, unknown>[]],
    ["cancelled", [{ ...fulfillment("ful_a", 1043), canceled_at: "2026-12-17T10:00:00.000Z" }]],
    ["without a stored label", [fulfillment("ful_a", 1043, { label_file_id: undefined })]],
  ])("refuses a shipment that is %s and marks nothing", async (_name, fulfillments) => {
    const { deps: d, updateFulfillment } = deps(fulfillments)
    await expect(printLabels(["ful_a"], d as any)).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      message: expect.stringContaining("ful_a"),
    })
    expect(updateFulfillment).not.toHaveBeenCalled()
  })

  it("still gives the PDF when a label can't be marked printed, and logs which", async () => {
    const { deps: d, updateFulfillment } = deps([fulfillment("ful_a", 1043), fulfillment("ful_b", 1044)], {
      file_ful_a: await onePagePdf(201),
      file_ful_b: await onePagePdf(202),
    })
    updateFulfillment.mockImplementation(async (id: string) => {
      if (id === "ful_a") throw new Error("database down")
      return {}
    })
    const logger = { warn: jest.fn() }

    const combined = await PDFDocument.load(await printLabels(["ful_a", "ful_b"], { ...d, logger } as any))

    expect(combined.getPageCount()).toBe(2)
    expect(updateFulfillment).toHaveBeenCalledWith("ful_b", expect.anything())
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("ful_a"))
  })

  it("refuses no labels and more than 100", async () => {
    const { deps: d } = deps([])
    await expect(printLabels([], d as any)).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
    const ids = Array.from({ length: 101 }, (_, i) => `ful_${i}`)
    await expect(printLabels(ids, d as any)).rejects.toMatchObject({
      type: MedusaError.Types.INVALID_DATA,
      message: "One PDF holds at most 100 labels",
    })
  })

  it("refuses when a stored label can't be read, naming its shipment, and marks nothing", async () => {
    const { deps: d, updateFulfillment } = deps([fulfillment("ful_a", 1043), fulfillment("ful_b", 1044)], {
      file_ful_a: await onePagePdf(201),
      file_ful_b: new Error("gone"),
    })
    await expect(printLabels(["ful_a", "ful_b"], d as any)).rejects.toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
      message: expect.stringContaining("MH1044"),
    })
    expect(updateFulfillment).not.toHaveBeenCalled()
  })
})
