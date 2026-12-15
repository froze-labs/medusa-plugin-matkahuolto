import { returnActions, returnStatusLabel } from "../returns"

const entry = (status: string, extra: Record<string, unknown> = {}) =>
  ({ return_id: "ret_1", fulfillment_id: "ful_1", status, has_label: false, canceled: false, ...extra }) as any

describe("returnActions", () => {
  it("offers Book again for a parcel that is pending or failed", () => {
    expect(returnActions(entry("pending")).canBookAgain).toBe(true)
    expect(returnActions(entry("failed")).canBookAgain).toBe(true)
    expect(returnActions(entry("booked")).canBookAgain).toBe(false)
    expect(returnActions(entry("not_supported")).canBookAgain).toBe(false)
  })

  it("offers to cancel a parcel that isn't cancelled yet", () => {
    expect(returnActions(entry("booked")).canCancel).toBe(true)
    expect(returnActions(entry("failed")).canCancel).toBe(true)
    expect(returnActions(entry("booked", { canceled: true })).canCancel).toBe(false)
  })

  it("offers the label of a booked parcel that has one", () => {
    expect(returnActions(entry("booked", { has_label: true })).canDownload).toBe(true)
    expect(returnActions(entry("booked")).canDownload).toBe(false)
    expect(returnActions(entry("booked", { has_label: true, canceled: true })).canDownload).toBe(false)
  })

  it("offers nothing on a cancelled parcel", () => {
    expect(returnActions(entry("failed", { canceled: true }))).toEqual({ canBookAgain: false, canCancel: false, canDownload: false })
  })
})

describe("returnStatusLabel", () => {
  it("says what each status means to the merchant", () => {
    expect(returnStatusLabel(entry("booked"))).toBe("Booked")
    expect(returnStatusLabel(entry("pending"))).toBe("Being booked")
    expect(returnStatusLabel(entry("failed"))).toBe("Not booked")
    expect(returnStatusLabel(entry("not_booked"))).toBe("Not booked with Matkahuolto")
    expect(returnStatusLabel(entry("not_supported"))).toBe("Claims and exchanges can't book a Matkahuolto return parcel yet")
    expect(returnStatusLabel(entry("booked", { canceled: true }))).toBe("Cancelled")
  })
})
