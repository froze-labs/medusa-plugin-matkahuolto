import { PDFDocument } from "pdf-lib"

/** One PDF of the given label PDFs: every page of each, in order, each keeping its own size. */
export async function combineLabels(pdfs: Uint8Array[]): Promise<Uint8Array> {
  const combined = await PDFDocument.create()
  for (const pdf of pdfs) {
    const label = await PDFDocument.load(pdf)
    const pages = await combined.copyPages(label, label.getPageIndices())
    for (const page of pages) combined.addPage(page)
  }
  return combined.save()
}
