import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { LABEL_FULFILLMENT_FIELDS } from "../../../../../lib/labels/batch"
import { GET } from "../route"

function request(query: Record<string, unknown>, fulfillments: Record<string, unknown>[] = []) {
  const graph = jest.fn().mockResolvedValue({ data: fulfillments })
  const req = { query, scope: { resolve: (key: string) => (key === ContainerRegistrationKeys.QUERY ? { graph } : undefined) } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any, graph }
}

describe("GET /admin/matkahuolto/labels", () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date("2026-12-17T12:00:00Z")))
  afterEach(() => jest.useRealTimers())

  it("lists the last 30 days' shipments whose labels aren't printed", async () => {
    const { req, res, graph } = request({}, [
      {
        id: "ful_1",
        provider_id: "matkahuolto_matkahuolto",
        created_at: "2026-12-17T09:12:00.000Z",
        canceled_at: null,
        data: { matkahuolto: { shipment_number: "MH0000001", label_file_id: "file_1" } },
        order: { id: "order_1", display_id: 1043, shipping_address: { first_name: "Testi", last_name: "Asiakas" } },
      },
    ])

    await GET(req, res)

    expect(graph).toHaveBeenCalledWith({
      entity: "fulfillment",
      fields: LABEL_FULFILLMENT_FIELDS,
      filters: {
        provider_id: { $like: "matkahuolto_%" },
        created_at: { $gte: new Date("2026-11-17T12:00:00Z") },
        canceled_at: null,
      },
    })
    expect(res.json).toHaveBeenCalledWith({
      labels: [
        {
          fulfillment_id: "ful_1",
          order_id: "order_1",
          display_id: 1043,
          customer_name: "Testi Asiakas",
          shipment_number: "MH0000001",
          booked_at: "2026-12-17T09:12:00.000Z",
          printed_at: null,
          has_label: true,
        },
      ],
    })
  })

  it("refuses an unknown printed filter", async () => {
    const { req, res } = request({ printed: "bogus" })
    await expect(GET(req, res)).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
  })
})
