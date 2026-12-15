import { returnActions, returnStatusLabel } from "../returns"

const entry = (status: string, extra: Record<string, unknown> = {}) =>
  ({ return_id: "ret_1", fulfillment_id: "ful_1", status, has_label: false, canceled: false, ...extra }) as any

describe("returnActions", () => {
  const now = new Date("2026-12-15T12:00:00Z")

  it("offers Book again for a failed parcel", () => {
    expect(returnActions(entry("failed"), now).canBookAgain).toBe(true)
    expect(returnActions(entry("booked"), now).canBookAgain).toBe(false)
    expect(returnActions(entry("not_supported"), now).canBookAgain).toBe(false)
  })

  it("offers Book again for a pending parcel only once its booking should have finished", () => {
    // Booking may still be running for a while, possibly in another process: a click then could book twice.
    expect(returnActions(entry("pending", { created_at: "2026-12-15T11:59:00Z" }), now).canBookAgain).toBe(false)
    expect(returnActions(entry("pending", { created_at: "2026-12-15T11:55:00Z" }), now).canBookAgain).toBe(true)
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
    expect(returnActions(entry("failed", { canceled: true }), now)).toEqual({ canBookAgain: false, canCancel: false, canDownload: false })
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
