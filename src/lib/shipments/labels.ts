import { MedusaError } from "@medusajs/framework/utils"

type FileService = {
  createFiles(data: { filename: string; mimeType: string; content: string; access: "private" }): Promise<{ id: string }>
}
type FulfillmentService = {
  updateFulfillment(id: string, data: { data: Record<string, unknown> }): Promise<unknown>
}

/**
 * Moves a booked shipment's label from the fulfillment's data to the File Module, as a private
 * file: labels show the customer's name and address. Keeps the file id on the fulfillment.
 * Returns the file id, or undefined when the fulfillment has no label to store.
 */
export async function storeLabel(
  fulfillment: { id: string; data?: Record<string, unknown> | null },
  services: { files: FileService; fulfillments: FulfillmentService }
): Promise<string | undefined> {
  const data = fulfillment.data
  const pdf = data?.matkahuolto_label_pdf as { file_name?: unknown; base64?: unknown } | undefined
  const booked = data?.matkahuolto
  if (!pdf || typeof pdf.base64 !== "string" || pdf.base64 === "" || typeof booked !== "object" || booked === null) {
    return undefined
  }

  const file = await services.files.createFiles({
    filename: typeof pdf.file_name === "string" && pdf.file_name ? pdf.file_name : "matkahuolto-label.pdf",
    mimeType: "application/pdf",
    content: pdf.base64,
    access: "private",
  })

  // Medusa merges JSON on update, so leaving the PDF out would keep it: it is set to null.
  await services.fulfillments.updateFulfillment(fulfillment.id, {
    data: {
      ...data,
      matkahuolto_label_pdf: null,
      matkahuolto: { ...(booked as Record<string, unknown>), label_file_id: file.id },
    },
  })
  return file.id
}

/**
 * {@link storeLabel} for a fulfillment by id. Medusa's fulfillmentCreated hook receives the
 * fulfillment as it was before the provider ran, without the booking, so it is read again.
 */
export async function storeFulfillmentLabel(
  fulfillmentId: string,
  services: {
    files: FileService
    fulfillments: FulfillmentService & {
      retrieveFulfillment(id: string): Promise<{ id: string; data?: Record<string, unknown> | null }>
    }
  }
): Promise<string | undefined> {
  const fulfillment = await services.fulfillments.retrieveFulfillment(fulfillmentId)
  return storeLabel(fulfillment, services)
}

/** A short-lived download link for a fulfillment's label. */
export async function labelDownloadUrl(
  data: Record<string, unknown> | null | undefined,
  files: { retrieveFile(id: string): Promise<{ url: string }> }
): Promise<string> {
  const booked = data?.matkahuolto as { label_file_id?: unknown } | undefined
  const fileId = booked?.label_file_id
  if (typeof fileId !== "string" || fileId === "") {
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "This fulfillment has no Matkahuolto label")
  }
  const { url } = await files.retrieveFile(fileId)
  return url
}
