import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { bookReturn, returnBookingDeps } from "../../lib/returns/book-return"
import handler, { config } from "../matkahuolto-return-booking"

jest.mock("../../lib/returns/book-return", () => ({
  bookReturn: jest.fn(),
  returnBookingDeps: jest.fn(() => ({ fake: "deps" })),
}))

function container() {
  const logger = { error: jest.fn() }
  return { resolve: (key: string) => (key === ContainerRegistrationKeys.LOGGER ? logger : undefined), logger }
}

describe("return booking subscriber", () => {
  beforeEach(() => jest.clearAllMocks())

  it("listens for requested returns", () => {
    expect(config.event).toBe("order.return_requested")
  })

  it("books the return's Matkahuolto parcel", async () => {
    ;(bookReturn as jest.Mock).mockResolvedValue([])
    const c = container()

    await handler({ event: { data: { order_id: "order_1", return_id: "ret_1" } }, container: c } as any)

    expect(returnBookingDeps).toHaveBeenCalledWith(c)
    expect(bookReturn).toHaveBeenCalledWith("ret_1", { fake: "deps" })
  })

  it("logs an unexpected error instead of throwing", async () => {
    ;(bookReturn as jest.Mock).mockRejectedValue(new Error("database down"))
    const c = container()

    await expect(
      handler({ event: { data: { order_id: "order_1", return_id: "ret_1" } }, container: c } as any)
    ).resolves.toBeUndefined()
    expect(c.logger.error).toHaveBeenCalledWith(expect.stringContaining("database down"))
  })
})
