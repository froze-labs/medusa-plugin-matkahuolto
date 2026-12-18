import type { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getPluginOptions } from "../lib/plugin-options"
import { findOpenShipments, syncShipments, trackingSyncDeps } from "../lib/tracking/sync"

/**
 * Looks up Matkahuolto's tracking events for open outgoing shipments, marks fully collected ones
 * delivered and announces status changes. Does nothing without the `tracking` option.
 */
export default async function matkahuoltoTracking(container: MedusaContainer): Promise<void> {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  try {
    const options = getPluginOptions(container)
    if (!options.tracking) return

    const deps = trackingSyncDeps(container, { ...options, tracking: options.tracking })
    const shipments = await findOpenShipments(deps)
    const result = await syncShipments(shipments, deps)
    if (result.new_events > 0 || result.delivered > 0) {
      logger.info(
        `Matkahuolto tracking: looked up ${result.looked_up} shipments, saved ${result.new_events} events, ` +
          `marked ${result.delivered} delivered`
      )
    }
  } catch (error) {
    logger.error(`Matkahuolto tracking failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

export const config = {
  name: "matkahuolto-tracking",
  schedule: "*/30 * * * *",
}
