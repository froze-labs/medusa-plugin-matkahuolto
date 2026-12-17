import { MedusaError } from "@medusajs/framework/utils"
import { LABEL_FULFILLMENT_FIELDS, type LabelRow, MAX_LABELS_PER_PDF, toLabelRow } from "./batch"
import { combineLabels } from "./combine"

type FulfillmentUpdater = {
  updateFulfillment(id: string, data: { data: Record<string, unknown> }): Promise<unknown>
}

/**
 * Marks a fulfillment's label printed. Medusa merges `data` on update, so only
 * `matkahuolto.label_printed_at` is written: other keys, changed meanwhile or not, are kept.
 */
export async function markLabelPrinted(
  fulfillment: { id: string },
  fulfillments: FulfillmentUpdater,
  now: Date
): Promise<void> {
  await fulfillments.updateFulfillment(fulfillment.id, {
    data: { matkahuolto: { label_printed_at: now.toISOString() } },
  })
}

export type PrintLabelsDeps = {
  query: { graph(config: Record<string, unknown>): Promise<{ data: unknown[] }> }
  files: { getAsBuffer(id: string): Promise<Buffer> }
  fulfillments: FulfillmentUpdater
  logger?: { warn(message: string): void }
  now?: () => Date
}

/**
 * One PDF of the labels of the given fulfillments, in ascending order number, and marks them
 * printed. Nothing is marked unless every label could be read and combined. A label that can't
 * be marked is logged and left unmarked, and the PDF is still given: printing it again is safer
 * than losing the PDF.
 */
export async function printLabels(ids: string[], deps: PrintLabelsDeps): Promise<Uint8Array> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Choose at least one label")
  }
  if (unique.length > MAX_LABELS_PER_PDF) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `One PDF holds at most ${MAX_LABELS_PER_PDF} labels`)
  }

  const { data } = await deps.query.graph({
    entity: "fulfillment",
    fields: LABEL_FULFILLMENT_FIELDS,
    filters: { id: unique },
  })
  const fulfillments = new Map((data as { id: string; data?: Record<string, unknown> | null }[]).map((f) => [f.id, f]))

  const chosen: { row: LabelRow; fulfillment: { id: string; data?: Record<string, unknown> | null } }[] = []
  const refused: string[] = []
  for (const id of unique) {
    const fulfillment = fulfillments.get(id)
    const row = fulfillment ? toLabelRow(fulfillment as any) : null
    if (!fulfillment || !row || !row.has_label) refused.push(id)
    else chosen.push({ row, fulfillment })
  }
  if (refused.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `These fulfillments have no Matkahuolto label to print: ${refused.join(", ")}`
    )
  }

  chosen.sort((a, b) => a.row.display_id - b.row.display_id || a.row.booked_at.localeCompare(b.row.booked_at))

  const pdfs: Uint8Array[] = []
  for (const { row, fulfillment } of chosen) {
    const fileId = (fulfillment.data?.matkahuolto as { label_file_id: string }).label_file_id
    try {
      pdfs.push(await deps.files.getAsBuffer(fileId))
    } catch {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `The label of shipment ${row.shipment_number} (order #${row.display_id}) could not be read from file storage`
      )
    }
  }
  const combined = await combineLabels(pdfs)

  const now = (deps.now ?? (() => new Date()))()
  for (const { row, fulfillment } of chosen) {
    try {
      await markLabelPrinted(fulfillment, deps.fulfillments, now)
    } catch (error) {
      deps.logger?.warn(
        `Matkahuolto: the label of ${fulfillment.id} (shipment ${row.shipment_number}) was printed but could not be marked printed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
  return combined
}
