import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

const options = jest.fn()
jest.mock("../../lib/plugin-options", () => ({ getPluginOptions: () => options() }))
jest.mock("../../lib/tracking/sync", () => ({
  findOpenShipments: jest.fn(),
  syncShipments: jest.fn(),
  trackingSyncDeps: jest.fn(() => ({ fake: "deps" })),
}))

import matkahuoltoTracking, { config } from "../matkahuolto-tracking"
import { findOpenShipments, syncShipments, trackingSyncDeps } from "../../lib/tracking/sync"

const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() }
const container = { resolve: (key: string) => (key === ContainerRegistrationKeys.LOGGER ? logger : undefined) } as any

beforeEach(() => jest.clearAllMocks())

describe("matkahuolto-tracking job", () => {
  it("runs every 30 minutes", () => {
    expect(config).toEqual({ name: "matkahuolto-tracking", schedule: "*/30 * * * *" })
  })

  it("does nothing when tracking isn't configured", async () => {
    options.mockReturnValue({ clientId: "x", clientSecret: "y", environment: "test" })
    await matkahuoltoTracking(container)
    expect(findOpenShipments).not.toHaveBeenCalled()
    expect(syncShipments).not.toHaveBeenCalled()
  })

  it("finds open shipments and syncs them", async () => {
    const tracking = { username: "u", password: "p" }
    options.mockReturnValue({ clientId: "x", clientSecret: "y", environment: "test", tracking })
    ;(findOpenShipments as jest.Mock).mockResolvedValue([{ fulfillment_id: "ful_1" }])
    ;(syncShipments as jest.Mock).mockResolvedValue({ looked_up: 1, new_events: 2, delivered: 0, announced: 1, failed_batches: 0, auth_failed: false })

    await matkahuoltoTracking(container)

    expect(trackingSyncDeps).toHaveBeenCalledWith(container, expect.objectContaining({ tracking }))
    expect(findOpenShipments).toHaveBeenCalledWith({ fake: "deps" })
    expect(syncShipments).toHaveBeenCalledWith([{ fulfillment_id: "ful_1" }], { fake: "deps" })
  })

  it("logs and swallows an unexpected error", async () => {
    options.mockReturnValue({ clientId: "x", clientSecret: "y", environment: "test", tracking: { username: "u", password: "p" } })
    ;(findOpenShipments as jest.Mock).mockRejectedValue(new Error("query failed"))

    await expect(matkahuoltoTracking(container)).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining("query failed"))
  })
})
