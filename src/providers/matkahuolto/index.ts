import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import MatkahuoltoFulfillmentProviderService from "./service"

export default ModuleProvider(Modules.FULFILLMENT, {
  services: [MatkahuoltoFulfillmentProviderService],
})
