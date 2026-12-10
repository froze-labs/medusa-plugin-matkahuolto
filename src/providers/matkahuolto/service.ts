import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions, type MatkahuoltoOptions } from "../../lib/options"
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

export type MatkahuoltoProviderOptions = MatkahuoltoOptions

/**
 * Placeholder Matkahuolto fulfillment provider. It registers with Medusa but does not
 * talk to Matkahuolto yet: it offers no options, rejects shipping options and checkout data,
 * and refuses to book or cancel shipments.
 */
class MatkahuoltoFulfillmentProviderService extends AbstractFulfillmentProviderService {
  static identifier = "matkahuolto"

  /**
   * Called by Medusa's provider loader at startup, before the provider is registered, so invalid
   * options stop Medusa from starting instead of failing on first use.
   */
  static validateOptions(options: Record<string, unknown>): void {
    parseMatkahuoltoOptions(options)
  }

  protected readonly options_: MatkahuoltoProviderOptions

  constructor(_container: InjectedDependencies, options: MatkahuoltoProviderOptions) {
    super()
    // Fails Medusa's startup with a readable message when the options are wrong.
    this.options_ = parseMatkahuoltoOptions(options)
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
