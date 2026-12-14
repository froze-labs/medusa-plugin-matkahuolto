import { createOrderFulfillmentWorkflow } from "@medusajs/medusa/core-flows"
import { StepResponse } from "@medusajs/framework/workflows-sdk"
import { Modules } from "@medusajs/framework/utils"
import { storeFulfillmentLabel } from "../../lib/shipments/labels"

/**
 * After a fulfillment is created, moves the label of a shipment booked with Matkahuolto to the
 * File Module. The label comes only with the booking, so it is kept as a private file and
 * downloaded through GET /admin/matkahuolto/fulfillments/:id/label.
 */
createOrderFulfillmentWorkflow.hooks.fulfillmentCreated(
  async ({ fulfillment }, { container }) => {
    const fileId = await storeFulfillmentLabel(fulfillment.id, {
      files: container.resolve(Modules.FILE),
      fulfillments: container.resolve(Modules.FULFILLMENT),
    })
    return new StepResponse(fileId, fileId)
  },
  async (fileId, { container }) => {
    // The fulfillment is being rolled back: its label must not stay behind.
    if (fileId) {
      await container.resolve(Modules.FILE).deleteFiles(fileId)
    }
  }
)
