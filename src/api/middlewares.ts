import {
  defineMiddlewares,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { getPluginOptions } from "../lib/plugin-options"
import { checkStoreReturn } from "../lib/returns/store-return-check"
import { refreshOrderDangerousGoods } from "../lib/shipments/order-dangerous-goods"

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

/**
 * Copies the order's products' current dangerous-goods details onto its Matkahuolto shipping
 * methods before Medusa creates a fulfillment from the admin, so booking sends them.
 */
export async function refreshDangerousGoodsBeforeFulfilment(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction
) {
  try {
    const orderId = req.params?.id || /\/admin\/orders\/([^/]+)\/fulfillments/.exec(req.path ?? "")?.[1] || ""
    await refreshOrderDangerousGoods(orderId, {
      query: req.scope.resolve(ContainerRegistrationKeys.QUERY),
      orders: req.scope.resolve(Modules.ORDER),
    })
    next()
  } catch (error) {
    next(error)
  }
}

export default defineMiddlewares({
  routes: [
    { matcher: "/store/returns", methods: ["POST"], middlewares: [storeReturnGuard] },
    { matcher: "/admin/orders/:id/fulfillments", methods: ["POST"], middlewares: [refreshDangerousGoodsBeforeFulfilment] },
  ],
})
