import { PDFDocument } from "pdf-lib"
import { combineLabels } from "../combine"

async function pdf(...sizes: [number, number][]) {
  const doc = await PDFDocument.create()
  for (const size of sizes) doc.addPage(size)
  return doc.save()
}

describe("combineLabels", () => {
  it("puts each label on its own page, in order, keeping its size", async () => {
    const combined = await PDFDocument.load(await combineLabels([await pdf([283, 425]), await pdf([420, 595])]))
    expect(combined.getPages().map((page) => [Math.round(page.getWidth()), Math.round(page.getHeight())])).toEqual([
      [283, 425],
      [420, 595],
    ])
  })

  it("keeps every page of a label with several pages", async () => {
    const combined = await PDFDocument.load(await combineLabels([await pdf([420, 595], [420, 595]), await pdf([283, 425])]))
    expect(combined.getPageCount()).toBe(3)
  })
})
