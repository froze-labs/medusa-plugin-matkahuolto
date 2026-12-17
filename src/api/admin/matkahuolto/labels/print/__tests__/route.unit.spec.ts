import { MedusaError, Modules } from "@medusajs/framework/utils"

jest.mock("../../../../../../lib/labels/print", () => ({ printLabels: jest.fn() }))
import { printLabels } from "../../../../../../lib/labels/print"
import { POST } from "../route"

function request(body: unknown) {
  const req = { body, scope: { resolve: (key: string) => ({ key }) } }
  const res = { setHeader: jest.fn(), send: jest.fn() }
  return { req: req as any, res: res as any }
}

describe("POST /admin/matkahuolto/labels/print", () => {
  it("sends the combined PDF as a download", async () => {
    ;(printLabels as jest.Mock).mockResolvedValue(new Uint8Array([37, 80, 68, 70]))
    const { req, res } = request({ fulfillment_ids: ["ful_a"] })

    await POST(req, res)

    expect(printLabels).toHaveBeenCalledWith(["ful_a"], expect.objectContaining({ files: { key: Modules.FILE }, fulfillments: { key: Modules.FULFILLMENT } }))
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/pdf")
    expect(res.setHeader).toHaveBeenCalledWith("Content-Disposition", 'attachment; filename="matkahuolto-labels.pdf"')
    expect(res.send).toHaveBeenCalledWith(Buffer.from([37, 80, 68, 70]))
  })

  it.each([[{}], [{ fulfillment_ids: "ful_a" }], [{ fulfillment_ids: ["ful_a", 3] }]])("refuses the body %j", async (body) => {
    const { req, res } = request(body)
    await expect(POST(req, res)).rejects.toMatchObject({ type: MedusaError.Types.INVALID_DATA })
  })
})
