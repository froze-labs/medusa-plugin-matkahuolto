import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions, type MatkahuoltoOptions } from "../../lib/options"
import { PickupPointClient, PickupPointsUnavailableError } from "../../lib/pickup-points/client"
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

export const PICKUP_POINT_PARCEL = "pickup_point_parcel"

/**
 * Matkahuolto fulfillment provider. Offers a pickup-point parcel option, checks the customer's
 * pickup point against Matkahuolto at checkout and records fulfillments in Medusa. Shipments are
 * not booked with Matkahuolto yet: the merchant books them in Matkahuolto's own service.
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
  protected pickupPoints_: Pick<PickupPointClient, "getById">

  constructor({ logger }: InjectedDependencies, options: MatkahuoltoProviderOptions) {
    super()
    // Fails Medusa's startup with a readable message when the options are wrong.
    this.options_ = parseMatkahuoltoOptions(options)
    this.pickupPoints_ = new PickupPointClient({
      customerNumber: this.options_.customerNumber,
      logger,
    })
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return [{ id: PICKUP_POINT_PARCEL, name: "Matkahuolto pickup-point parcel" }]
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return data.id === PICKUP_POINT_PARCEL
  }

  /**
   * Checks the pickup point the customer chose and stores Matkahuolto's details of it on the
   * shipping method, so the order keeps the address even if the point later closes.
   */
  async validateFulfillmentData(
    _optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext
  ): Promise<Record<string, unknown>> {
    const id = typeof data.pickup_point_id === "string" ? data.pickup_point_id.trim() : ""
    if (!id) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Choose a Matkahuolto pickup point: pickup_point_id is required"
      )
    }

    let point
    try {
      point = await this.pickupPoints_.getById(id)
    } catch (error) {
      if (error instanceof PickupPointsUnavailableError) {
        throw new MedusaError(
          MedusaError.Types.UNEXPECTED_STATE,
          "The pickup point can't be checked right now. Please try again later."
        )
      }
      throw error
    }
    if (!point) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The chosen Matkahuolto pickup point was not found. Choose another pickup point."
      )
    }

    // Only what the plugin checked is stored: other keys sent by the storefront are dropped.
    return { pickup_point_id: id, pickup_point: point }
  }

  async canCalculate(_data: CreateShippingOptionDTO): Promise<boolean> {
    return false
  }

  // Records the fulfillment in Medusa only. The merchant books the shipment with Matkahuolto
  // and adds its tracking number to the fulfillment.
  async createFulfillment(
    data: Record<string, unknown>,
    _items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
    _order: Partial<FulfillmentOrderDTO> | undefined,
    _fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>
  ): Promise<CreateFulfillmentResult> {
    return { data: { ...data, booked_with_matkahuolto: false }, labels: [] }
  }

  // Nothing was booked with Matkahuolto, so there is nothing to cancel there.
  async cancelFulfillment(_data: Record<string, unknown>): Promise<Record<string, unknown>> {
    return {}
  }

  async createReturnFulfillment(
    _fulfillment: Record<string, unknown>
  ): Promise<CreateFulfillmentResult> {
    throw notImplemented("createReturnFulfillment")
  }

  async getFulfillmentDocuments(_data: Record<string, unknown>): Promise<never[]> {
    return []
  }

  async getReturnDocuments(_data: Record<string, unknown>): Promise<never[]> {
    return []
  }

  async getShipmentDocuments(_data: Record<string, unknown>): Promise<never[]> {
    return []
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
