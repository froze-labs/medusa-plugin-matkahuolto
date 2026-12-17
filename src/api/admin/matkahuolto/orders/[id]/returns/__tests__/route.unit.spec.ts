import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { GET } from "../route"

function request(returns: Record<string, unknown>[]) {
  const graph = jest.fn().mockResolvedValue({ data: returns })
  const req = { params: { id: "order_1" }, scope: { resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? { graph } : undefined) } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any, graph }
}

describe("GET /admin/matkahuolto/orders/:id/returns", () => {
  it("lists the order's Matkahuolto return parcels, with cancelled ones marked", async () => {
    const { req, res, graph } = request([
      {
        id: "ret_1",
        fulfillments: [
          {
            id: "ful_1",
            provider_id: "matkahuolto_matkahuolto",
            canceled_at: null,
            created_at: "2026-12-15T11:00:00.000Z",
            data: { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH1", activation_code: "7654321", label_file_id: "file_1" } },
          },
          { id: "ful_2", provider_id: "matkahuolto_matkahuolto", canceled_at: "2026-12-15", data: { matkahuolto_return: { status: "failed", error: "x" } } },
          { id: "ful_3", provider_id: "manual_manual", canceled_at: null, data: {} },
        ],
      },
      { id: "ret_2", fulfillments: [] },
    ])

    await GET(req, res)

    expect(graph).toHaveBeenCalledWith(expect.objectContaining({ entity: "return", filters: { order_id: "order_1" } }))
    expect(res.json).toHaveBeenCalledWith({
      returns: [
        { return_id: "ret_1", fulfillment_id: "ful_1", status: "booked", shipment_number: "MH1", activation_code: "7654321", has_label: true, canceled: false, created_at: "2026-12-15T11:00:00.000Z" },
        { return_id: "ret_1", fulfillment_id: "ful_2", status: "failed", error: "x", has_label: false, canceled: true },
      ],
    })
  })

  it("shows a claim's or exchange's waiting parcel as not supported, as it will never be booked", async () => {
    const { req, res } = request([
      {
        id: "ret_3",
        claim_id: "claim_1",
        fulfillments: [{ id: "ful_4", provider_id: "matkahuolto_matkahuolto", canceled_at: null, data: { matkahuolto_return: { status: "pending" } } }],
      },
    ])

    await GET(req, res)

    expect(res.json).toHaveBeenCalledWith({
      returns: [{ return_id: "ret_3", fulfillment_id: "ful_4", status: "not_supported", has_label: false, canceled: false }],
    })
  })
})
