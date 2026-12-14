import { MedusaError } from "@medusajs/framework/utils"
import { labelDownloadUrl, storeFulfillmentLabel, storeLabel } from "../labels"

const fulfillment = (data: Record<string, unknown> | null) => ({ id: "ful_1", data })
const booked = {
  pickup_point_id: "8149",
  booked_with_matkahuolto: true,
  matkahuolto: { shipment_number: "MH000000001FI", parcel_numbers: ["MH000000001FI"] },
  matkahuolto_label_pdf: { file_name: "MH000000001FI.pdf", base64: "JVBERi0xLjQK" },
}

function services() {
  return {
    files: {
      createFiles: jest.fn().mockResolvedValue({ id: "private-1-MH000000001FI.pdf", url: "file://x" }),
      retrieveFile: jest.fn().mockResolvedValue({ id: "private-1-MH000000001FI.pdf", url: "https://files.example.com/signed" }),
    },
    fulfillments: { updateFulfillment: jest.fn().mockResolvedValue({}) },
  }
}

describe("storeLabel", () => {
  it("saves the label as a private PDF and keeps only its file id on the fulfillment (the PDF is set to null, as Medusa merges JSON)", async () => {
    const s = services()

    await expect(storeLabel(fulfillment(booked), s)).resolves.toBe("private-1-MH000000001FI.pdf")

    expect(s.files.createFiles).toHaveBeenCalledWith({
      filename: "MH000000001FI.pdf",
      mimeType: "application/pdf",
      content: "JVBERi0xLjQK",
      access: "private",
    })
    expect(s.fulfillments.updateFulfillment).toHaveBeenCalledWith("ful_1", {
      data: {
        pickup_point_id: "8149",
        booked_with_matkahuolto: true,
        matkahuolto_label_pdf: null,
        matkahuolto: {
          shipment_number: "MH000000001FI",
          parcel_numbers: ["MH000000001FI"],
          label_file_id: "private-1-MH000000001FI.pdf",
        },
      },
    })
  })

  it.each([
    ["another provider's fulfillment", null],
    ["a fulfillment recorded without booking", { booked_with_matkahuolto: false }],
    ["a label without content", { ...booked, matkahuolto_label_pdf: { file_name: "x.pdf" } }],
  ])("does nothing for %s", async (_case, data) => {
    const s = services()
    await expect(storeLabel(fulfillment(data), s)).resolves.toBeUndefined()
    expect(s.files.createFiles).not.toHaveBeenCalled()
    expect(s.fulfillments.updateFulfillment).not.toHaveBeenCalled()
  })
})

describe("storeFulfillmentLabel", () => {
  it("reads the fulfillment as stored, because Medusa's hook gets its data from before the provider ran", async () => {
    const s = services()
    const fulfillments = {
      ...s.fulfillments,
      retrieveFulfillment: jest.fn().mockResolvedValue(fulfillment(booked)),
    }

    await expect(storeFulfillmentLabel("ful_1", { files: s.files, fulfillments })).resolves.toBe(
      "private-1-MH000000001FI.pdf"
    )
    expect(fulfillments.retrieveFulfillment).toHaveBeenCalledWith("ful_1")
    expect(s.files.createFiles).toHaveBeenCalled()
  })
})

describe("labelDownloadUrl", () => {
  it("returns a fresh download link for the fulfillment's label", async () => {
    const s = services()
    const data = { matkahuolto: { shipment_number: "MH1", label_file_id: "private-1-MH1.pdf" } }
    await expect(labelDownloadUrl(data, s.files)).resolves.toBe("https://files.example.com/signed")
    expect(s.files.retrieveFile).toHaveBeenCalledWith("private-1-MH1.pdf")
  })

  it("says so when the fulfillment has no label", async () => {
    await expect(labelDownloadUrl({ matkahuolto: { shipment_number: "MH1" } }, services().files)).rejects.toMatchObject({
      type: MedusaError.Types.NOT_FOUND,
    })
    await expect(labelDownloadUrl(null, services().files)).rejects.toMatchObject({ type: MedusaError.Types.NOT_FOUND })
  })
})
