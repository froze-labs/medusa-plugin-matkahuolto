import { trackingBadgeColor, trackingStatusLabel, visibleShipments } from "../tracking"

describe("trackingStatusLabel", () => {
  it.each([
    [null, "Waiting for first event"],
    ["registered", "Registered"],
    ["in_transit", "In transit"],
    ["delivery_failed", "Delivery failed"],
    ["ready_for_pickup", "Ready for pickup"],
    ["delivered", "Delivered"],
    ["returned", "Returned to sender"],
    ["cancelled", "Cancelled"],
  ] as const)("labels %s as %s", (status, label) => {
    expect(trackingStatusLabel(status)).toBe(label)
  })
})

describe("trackingBadgeColor", () => {
  it.each([
    ["delivered", "green"],
    ["ready_for_pickup", "blue"],
    ["delivery_failed", "red"],
    ["returned", "red"],
    ["cancelled", "red"],
    ["in_transit", "orange"],
    ["registered", "orange"],
    [null, "grey"],
  ] as const)("colours %s %s", (status, color) => {
    expect(trackingBadgeColor(status)).toBe(color)
  })
})

describe("visibleShipments", () => {
  const entry = (id: string, canceled: boolean) => ({
    fulfillment_id: id,
    shipment_number: `MH-${id}`,
    parcel_count: 1,
    status: null,
    delivered: false,
    canceled,
    events: [],
  })

  it("leaves out shipments whose fulfillment was cancelled, as their booking was deleted", () => {
    expect(visibleShipments([entry("a", false), entry("b", true)]).map((s) => s.fulfillment_id)).toEqual(["a"])
  })
})
