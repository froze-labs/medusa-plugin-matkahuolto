import TrackingModule, { MatkahuoltoTrackingModuleService } from "../index"

// Query (and the read-only link to fulfillments) calls list<Entity>s on the service, where the
// entity name comes from the model's name. A mismatch only shows when an app loads the link.
describe("matkahuoltoTracking module", () => {
  it("has a list method on its service for every linkable entity", () => {
    const keys = Object.keys(TrackingModule.linkable)
    expect(keys).toEqual(expect.arrayContaining(["trackingEvent", "trackingShipment"]))
    for (const key of keys) {
      const method = `list${key[0].toUpperCase()}${key.slice(1)}s`
      expect(typeof (MatkahuoltoTrackingModuleService.prototype as any)[method]).toBe("function")
    }
  })
})
