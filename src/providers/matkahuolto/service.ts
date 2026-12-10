import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import type {
  CreateFulfillmentResult,
  CreateShippingOptionDTO,
  FulfillmentDTO,
  FulfillmentItemDTO,
  FulfillmentOption,
  FulfillmentOrderDTO,
  Logger,
  ValidateFulfillmentDataContext,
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

  async validateFulfillmentData(
    _optionData: Record<string, unknown>,
    _data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext
  ): Promise<Record<string, unknown>> {
    throw notImplemented("validateFulfillmentData")
  }

  async canCalculate(_data: CreateShippingOptionDTO): Promise<boolean> {
    return false
  }

  async createFulfillment(
    _data: Record<string, unknown>,
    _items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
    _order: Partial<FulfillmentOrderDTO> | undefined,
    _fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>
  ): Promise<CreateFulfillmentResult> {
    throw notImplemented("createFulfillment")
  }

  async cancelFulfillment(_data: Record<string, unknown>): Promise<Record<string, unknown>> {
    throw notImplemented("cancelFulfillment")
  }

  async createReturnFulfillment(
    _fulfillment: Record<string, unknown>
  ): Promise<CreateFulfillmentResult> {
    throw notImplemented("createReturnFulfillment")
  }

  async getFulfillmentDocuments(_data: Record<string, unknown>): Promise<never[]> {
    throw notImplemented("getFulfillmentDocuments")
  }

  async getReturnDocuments(_data: Record<string, unknown>): Promise<never[]> {
    throw notImplemented("getReturnDocuments")
  }

  async getShipmentDocuments(_data: Record<string, unknown>): Promise<never[]> {
    throw notImplemented("getShipmentDocuments")
  }

  async retrieveDocuments(
    _fulfillmentData: Record<string, unknown>,
    _documentType: string
  ): Promise<void> {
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
