import { downloadState, formatDate, initialSelection, labelsFileName } from "../labels"

const row = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    fulfillment_id: id,
    order_id: "order_1",
    display_id: 1043,
    customer_name: "Testi Asiakas",
    shipment_number: "MH0000001",
    booked_at: "2026-12-17T09:12:00.000Z",
    printed_at: null,
    has_label: true,
    ...extra,
  }) as any

describe("initialSelection", () => {
  it("ticks the labels not printed yet that have a stored label", () => {
    const rows = [row("ful_1"), row("ful_2", { printed_at: "2026-12-16T08:00:00.000Z" }), row("ful_3", { has_label: false })]
    expect([...initialSelection(rows)]).toEqual(["ful_1"])
  })

  it("ticks at most 100, the lowest order numbers first, so a long backlog can be printed at once", () => {
    const rows = Array.from({ length: 101 }, (_, i) => row(`ful_${i}`, { display_id: 2000 - i }))
    const selected = initialSelection(rows)
    expect(selected.size).toBe(100)
    expect(selected.has("ful_0")).toBe(false)
    expect(selected.has("ful_100")).toBe(true)
  })

  it("ticks the new unprinted set after a print", () => {
    const before = [row("ful_1"), row("ful_2")]
    const after = [row("ful_1", { printed_at: "2026-12-17T12:00:00.000Z" }), row("ful_2", { printed_at: "2026-12-17T12:00:00.000Z" }), row("ful_4")]
    expect([...initialSelection(before)]).toEqual(["ful_1", "ful_2"])
    expect([...initialSelection(after)]).toEqual(["ful_4"])
  })
})

describe("downloadState", () => {
  const ids = (n: number) => new Set(Array.from({ length: n }, (_, i) => `ful_${i}`))

  it("disables the download with nothing ticked", () => {
    expect(downloadState(ids(0))).toEqual({ disabled: true })
  })

  it("allows 1 to 100 labels", () => {
    expect(downloadState(ids(1))).toEqual({ disabled: false })
    expect(downloadState(ids(100))).toEqual({ disabled: false })
  })

  it("disables more than 100 labels, saying why", () => {
    expect(downloadState(ids(101))).toEqual({ disabled: true, note: "One PDF holds at most 100 labels" })
  })
})

describe("labelsFileName", () => {
  it("names the file by the local date", () => {
    expect(labelsFileName(new Date(2026, 0, 5, 23, 30))).toBe("matkahuolto-labels-2026-01-05.pdf")
  })
})

describe("formatDate", () => {
  it("writes a day and month the Finnish way", () => {
    expect(formatDate(new Date(2026, 11, 6, 9, 5).toISOString())).toBe("6.12.")
    expect(formatDate(new Date(2026, 11, 6, 9, 5).toISOString(), { time: true })).toBe("6.12. 09:05")
  })
})
