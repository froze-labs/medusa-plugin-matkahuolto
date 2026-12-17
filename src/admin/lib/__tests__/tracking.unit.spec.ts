import { trackingBadgeColor, trackingStatusLabel } from "../tracking"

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
