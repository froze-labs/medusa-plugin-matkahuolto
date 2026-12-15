import { MedusaError } from "@medusajs/framework/utils"
import { bookReturn } from "../../../../../../../lib/returns/book-return"
import { POST } from "../route"

jest.mock("../../../../../../../lib/returns/book-return", () => ({
  bookReturn: jest.fn(),
  returnBookingDeps: jest.fn(() => ({ fake: "deps" })),
}))

function request() {
  const req = { params: { id: "ret_1" }, scope: { resolve: jest.fn() } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any }
}

describe("POST /admin/matkahuolto/returns/:id/book", () => {
  it("books the return's parcel again and answers what happened", async () => {
    ;(bookReturn as jest.Mock).mockResolvedValue([{ fulfillment_id: "ful_1", status: "booked" }])
    const { req, res } = request()

    await POST(req, res)

    expect(bookReturn).toHaveBeenCalledWith("ret_1", { fake: "deps" })
    expect(res.json).toHaveBeenCalledWith({ bookings: [{ fulfillment_id: "ful_1", status: "booked" }] })
  })

  it("answers 404 for a return without a Matkahuolto return parcel", async () => {
    ;(bookReturn as jest.Mock).mockResolvedValue(null)
    const { req, res } = request()

    await expect(POST(req, res)).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })
})
