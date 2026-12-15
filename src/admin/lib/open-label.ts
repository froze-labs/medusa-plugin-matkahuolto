import { toast } from "@medusajs/ui"
import { adminFetch } from "./api"

/**
 * Opens a fulfillment's label. The tab is opened before the request, so browsers don't block it
 * as a pop-up, and then sent to the short-lived download link.
 */
export async function openLabel(fulfillmentId: string) {
  const tab = window.open("", "_blank")
  try {
    const body = await adminFetch(`/admin/matkahuolto/fulfillments/${fulfillmentId}/label`)
    if (typeof body.url !== "string") throw new Error("The label could not be loaded")
    if (tab) tab.location.href = body.url
    else window.location.href = body.url
  } catch (error) {
    tab?.close()
    toast.error(error instanceof Error ? error.message : "The label could not be loaded")
  }
}
