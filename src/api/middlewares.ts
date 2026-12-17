import {
  defineMiddlewares,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getPluginOptions } from "../lib/plugin-options"
import { checkStoreReturn } from "../lib/returns/store-return-check"

/**
 * Checks a storefront return that uses a Matkahuolto return parcel before Medusa creates it: the
 * plugin's `returns.allowCustomerReturns` option, and that the parcel can be booked.
 */
export async function storeReturnGuard(req: MedusaRequest, _res: MedusaResponse, next: MedusaNextFunction) {
  try {
    await checkStoreReturn(req.body, {
      query: req.scope.resolve(ContainerRegistrationKeys.QUERY),
      options: getPluginOptions(req.scope),
    })
    next()
  } catch (error) {
    next(error)
  }
}

export default defineMiddlewares({
  routes: [{ matcher: "/store/returns", methods: ["POST"], middlewares: [storeReturnGuard] }],
})
