import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils"
import { GET } from "../route"

function request(fulfillment: Record<string, unknown> | undefined) {
  const graph = jest.fn().mockResolvedValue({ data: fulfillment ? [fulfillment] : [] })
  const retrieveFile = jest.fn().mockResolvedValue({ url: "https://files.example.com/label.pdf" })
  const updateFulfillment = jest.fn().mockResolvedValue({})
  const services: Record<string, unknown> = {
    [ContainerRegistrationKeys.QUERY]: { graph },
    [Modules.FILE]: { retrieveFile },
    [Modules.FULFILLMENT]: { updateFulfillment },
  }
  const req = { params: { id: "ful_1" }, scope: { resolve: (key: string) => services[key] } }
  const res = { json: jest.fn() }
  return { req: req as any, res: res as any, updateFulfillment }
}

describe("GET /admin/matkahuolto/fulfillments/:id/label", () => {
  beforeEach(() => jest.useFakeTimers().setSystemTime(new Date("2026-12-17T12:00:00Z")))
  afterEach(() => jest.useRealTimers())

  it("gives the label's download link and marks the label printed", async () => {
    const data = { other: "kept", matkahuolto: { shipment_number: "MH0000001", label_file_id: "file_1" } }
    const { req, res, updateFulfillment } = request({ id: "ful_1", data })

    await GET(req, res)

    expect(res.json).toHaveBeenCalledWith({ url: "https://files.example.com/label.pdf" })
    expect(updateFulfillment).toHaveBeenCalledWith("ful_1", {
      data: { ...data, matkahuolto: { ...data.matkahuolto, label_printed_at: "2026-12-17T12:00:00.000Z" } },
    })
  })

  it("marks nothing when the fulfillment has no label", async () => {
    const { req, res, updateFulfillment } = request({ id: "ful_1", data: { matkahuolto: { shipment_number: "MH0000001" } } })
    await expect(GET(req, res)).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
    expect(updateFulfillment).not.toHaveBeenCalled()
  })
})
