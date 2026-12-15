import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { GET } from "../route"

function request(record: Record<string, unknown> | undefined) {
  const graph = jest.fn().mockResolvedValue({ data: record ? [record] : [] })
  const files = { retrieveFile: jest.fn().mockResolvedValue({ url: "https://files.example.com/label.pdf?sig=1" }) }
  const services: Record<string, unknown> = { [ContainerRegistrationKeys.QUERY]: { graph }, [Modules.FILE]: files }
  const req = { params: { id: "ret_1" }, scope: { resolve: (key: string) => services[key] } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any }
}

const fulfillment = (data: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id: "ful_1",
  provider_id: "matkahuolto_matkahuolto",
  canceled_at: null,
  data,
  ...extra,
})

describe("GET /store/matkahuolto/returns/:id", () => {
  it("gives the activation code, shipment number and a fresh label link of a booked return", async () => {
    const { req, res } = request({
      id: "ret_1",
      fulfillments: [
        fulfillment({
          matkahuolto_return: { status: "booked" },
          matkahuolto: { shipment_number: "MH1", activation_code: "7654321", label_file_id: "file_1" },
        }),
      ],
    })

    await GET(req, res)

    expect(res.json).toHaveBeenCalledWith({
      return_id: "ret_1",
      status: "booked",
      activation_code: "7654321",
      shipment_number: "MH1",
      label_url: "https://files.example.com/label.pdf?sig=1",
    })
  })

  it("tells the storefront a booking failed, without the reason", async () => {
    const { req, res } = request({
      id: "ret_1",
      fulfillments: [fulfillment({ matkahuolto_return: { status: "failed", error: "internal detail" } })],
    })

    await GET(req, res)

    expect(res.json).toHaveBeenCalledWith({ return_id: "ret_1", status: "failed" })
  })

  it("answers pending while the parcel is being booked", async () => {
    const { req, res } = request({ id: "ret_1", fulfillments: [fulfillment({ matkahuolto_return: { status: "pending" } })] })

    await GET(req, res)

    expect(res.json).toHaveBeenCalledWith({ return_id: "ret_1", status: "pending" })
  })

  it.each([
    ["an unknown return", undefined],
    ["a return without a Matkahuolto parcel", { id: "ret_1", fulfillments: [fulfillment({}, { provider_id: "manual_manual" })] }],
    [
      "a return whose parcel was cancelled",
      { id: "ret_1", fulfillments: [fulfillment({ matkahuolto_return: { status: "booked" } }, { canceled_at: "2026-12-15" })] },
    ],
  ])("answers 404 for %s", async (_name, record) => {
    const { req, res } = request(record as Record<string, unknown> | undefined)

    await expect(GET(req, res)).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })
})
