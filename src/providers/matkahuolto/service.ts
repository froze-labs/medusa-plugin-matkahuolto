import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import type {
  CreateFulfillmentResult,
  FulfillmentOption,
  Logger,
} from "@medusajs/framework/types"

type InjectedDependencies = {
  logger?: Logger
}

// Real options (credentials, customer number, sender address, ...) are added in Phase 1.
export type MatkahuoltoProviderOptions = Record<string, never>

/**
 * Placeholder Matkahuolto fulfillment provider. It registers with Medusa but does not
 * talk to Matkahuolto yet: it offers no options, rejects shipping options and checkout data,
 * and refuses to book or cancel shipments.
 */
class MatkahuoltoFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "matkahuolto"

  protected readonly options_: MatkahuoltoProviderOptions

  constructor(_container: InjectedDependencies, options: MatkahuoltoProviderOptions) {
    super()
    this.options_ = options
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return []
  }

  // No Matkahuolto products exist yet, so no shipping option can be valid.
  async validateOption(_data: Record<string, unknown>): Promise<boolean> {
    return false
  }

  async validateFulfillmentData(): Promise<Record<string, unknown>> {
    throw notImplemented("validateFulfillmentData")
  }

  async canCalculate(): Promise<boolean> {
    return false
  }

  async createFulfillment(): Promise<CreateFulfillmentResult> {
    throw notImplemented("createFulfillment")
  }

  async cancelFulfillment(): Promise<Record<string, unknown>> {
    throw notImplemented("cancelFulfillment")
  }

  async createReturnFulfillment(): Promise<CreateFulfillmentResult> {
    throw notImplemented("createReturnFulfillment")
  }

  async getFulfillmentDocuments(): Promise<never[]> {
    throw notImplemented("getFulfillmentDocuments")
  }

  async getReturnDocuments(): Promise<never[]> {
    throw notImplemented("getReturnDocuments")
  }

  async getShipmentDocuments(): Promise<never[]> {
    throw notImplemented("getShipmentDocuments")
  }

  async retrieveDocuments(): Promise<void> {
    throw notImplemented("retrieveDocuments")
  }
}

function notImplemented(method: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `Matkahuolto provider: ${method} not implemented yet`
  )
}

export default MatkahuoltoFulfillmentProviderService
