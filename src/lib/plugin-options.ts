import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions, type MatkahuoltoOptions } from "./options"

export const PLUGIN_NAME = "@froze-labs/medusa-plugin-matkahuolto"

type PluginEntry = string | { resolve?: string; options?: unknown }

/** Reads and validates this plugin's options from medusa-config's `plugins` list. */
export function getPluginOptions(container: { resolve: (key: string) => unknown }): MatkahuoltoOptions {
  const configModule = container.resolve(ContainerRegistrationKeys.CONFIG_MODULE) as { plugins?: PluginEntry[] }
  const entry = (configModule.plugins ?? []).find((plugin) =>
    typeof plugin === "string" ? plugin === PLUGIN_NAME : plugin.resolve === PLUGIN_NAME
  )

  if (entry === undefined) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Matkahuolto plugin: ${PLUGIN_NAME} is not registered in medusa-config's plugins`
    )
  }

  return parseMatkahuoltoOptions(typeof entry === "string" ? undefined : entry.options)
}
