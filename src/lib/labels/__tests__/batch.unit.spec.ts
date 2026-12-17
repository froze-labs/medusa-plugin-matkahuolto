import { labelRows, toLabelRow } from "../batch"

function fulfillment(overrides: Record<string, any> = {}) {
  return {
    id: "ful_1",
    provider_id: "matkahuolto_matkahuolto",
    created_at: "2026-12-17T09:12:00.000Z",
    canceled_at: null,
    data: { matkahuolto: { shipment_number: "MH0000001", label_file_id: "file_1" } },
    order: { id: "order_1", display_id: 1043, shipping_address: { first_name: "Testi", last_name: "Asiakas" } },
    ...overrides,
  }
}

describe("toLabelRow", () => {
  it("maps a booked outgoing shipment", () => {
    expect(toLabelRow(fulfillment())).toEqual({
      fulfillment_id: "ful_1",
      order_id: "order_1",
      display_id: 1043,
      customer_name: "Testi Asiakas",
      shipment_number: "MH0000001",
      booked_at: "2026-12-17T09:12:00.000Z",
      printed_at: null,
      has_label: true,
    })
  })

  it.each([
    ["cancelled", { canceled_at: "2026-12-17T10:00:00.000Z" }],
    ["another provider", { provider_id: "manual_manual" }],
    ["no order", { order: null }],
    ["a return parcel", { data: { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH2", label_file_id: "file_2" } } }],
    ["not booked", { data: { booked_with_matkahuolto: false } }],
  ])("leaves out a fulfillment that is %s", (_name, overrides) => {
    expect(toLabelRow(fulfillment(overrides))).toBeNull()
  })

  it("marks a shipment without a stored label", () => {
    expect(toLabelRow(fulfillment({ data: { matkahuolto: { shipment_number: "MH0000001" } } }))?.has_label).toBe(false)
  })

  it("copies when the label was printed", () => {
    const row = toLabelRow(
      fulfillment({ data: { matkahuolto: { shipment_number: "MH0000001", label_file_id: "file_1", label_printed_at: "2026-12-16T08:00:00.000Z" } } })
    )
    expect(row?.printed_at).toBe("2026-12-16T08:00:00.000Z")
  })

  it("has no customer name when the order has no shipping address", () => {
    expect(toLabelRow(fulfillment({ order: { id: "order_1", display_id: 1043, shipping_address: null } }))?.customer_name).toBeNull()
  })
})

describe("labelRows", () => {
  const rows = [
    fulfillment({ id: "ful_old", created_at: "2026-12-15T09:00:00.000Z" }),
    fulfillment({ id: "ful_cancelled", canceled_at: "2026-12-17T10:00:00.000Z" }),
    fulfillment({
      id: "ful_printed",
      created_at: "2026-12-16T09:00:00.000Z",
      data: { matkahuolto: { shipment_number: "MH3", label_file_id: "file_3", label_printed_at: "2026-12-16T10:00:00.000Z" } },
    }),
    fulfillment({ id: "ful_new", created_at: "2026-12-17T09:00:00.000Z" }),
  ]

  it("lists all shipments, newest first", () => {
    expect(labelRows(rows, { printed: "all" }).map((row) => row.fulfillment_id)).toEqual(["ful_new", "ful_printed", "ful_old"])
  })

  it("keeps only labels not printed yet", () => {
    expect(labelRows(rows, { printed: "false" }).map((row) => row.fulfillment_id)).toEqual(["ful_new", "ful_old"])
  })
})
