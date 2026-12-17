import { Module } from "@medusajs/framework/utils"
import MatkahuoltoTrackingModuleService from "./service"

export const MATKAHUOLTO_TRACKING_MODULE = "matkahuoltoTracking"

export default Module(MATKAHUOLTO_TRACKING_MODULE, { service: MatkahuoltoTrackingModuleService })

export { MatkahuoltoTrackingModuleService }
