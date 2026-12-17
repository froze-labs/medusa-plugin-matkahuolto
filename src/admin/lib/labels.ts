/** A booked outgoing shipment, as `GET /admin/matkahuolto/labels` lists it. */
export type AdminLabelRow = {
  fulfillment_id: string
  order_id: string
  display_id: number
  customer_name: string | null
  shipment_number: string
  booked_at: string
  printed_at: string | null
  has_label: boolean
}

/** The most labels one PDF holds; the server refuses more. */
export const MAX_LABELS_PER_PDF = 100

/**
 * The labels ticked when the list loads: those not printed yet that have a stored label, at most
 * one PDF's worth, the lowest order numbers first.
 */
export function initialSelection(rows: AdminLabelRow[]): Set<string> {
  return new Set(
    rows
      .filter((row) => row.printed_at === null && row.has_label)
      .sort((a, b) => a.display_id - b.display_id)
      .slice(0, MAX_LABELS_PER_PDF)
      .map((row) => row.fulfillment_id)
  )
}

/** Whether **Download labels** can be clicked for the ticked labels, and why not. */
export function downloadState(selected: Set<string>): { disabled: boolean; note?: string } {
  if (selected.size === 0) return { disabled: true }
  if (selected.size > MAX_LABELS_PER_PDF) {
    return { disabled: true, note: `One PDF holds at most ${MAX_LABELS_PER_PDF} labels` }
  }
  return { disabled: false }
}

const pad = (value: number) => String(value).padStart(2, "0")

/** The combined PDF's file name, by the local date: `matkahuolto-labels-2026-12-17.pdf`. */
export function labelsFileName(now: Date): string {
  return `matkahuolto-labels-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.pdf`
}

/** A day and month the Finnish way ("6.12."), with the time if asked ("6.12. 09:05"). */
export function formatDate(iso: string, options: { time?: boolean } = {}): string {
  const date = new Date(iso)
  const day = `${date.getDate()}.${date.getMonth() + 1}.`
  return options.time ? `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}` : day
}
