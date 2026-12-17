import { savedServices } from "../../lib/additional-services"
import { RETURN_PARCEL_OPTION } from "../../lib/returns/return-option"
import {
  AbstractFulfillmentProviderService,
  MedusaError,
} from "@medusajs/framework/utils"
import { parseMatkahuoltoOptions, type MatkahuoltoOptions } from "../../lib/options"
import {
  getPickupPointClient,
  PickupPointsUnavailableError,
  type PickupPointClient,
} from "../../lib/pickup-points/client"
import { getMatkahuoltoApi } from "../../lib/matkahuolto-api"
import { ShipmentClient } from "../../lib/shipments/client"
import {
  isOutgoingProduct,
  methodProduct,
  OUTGOING_PRODUCTS,
  PRODUCT_KEY,
  servicesForProduct,
} from "../../lib/shipments/products"
import { buildShipmentRequest, shipmentWeightKg } from "../../lib/shipments/request"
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
export const HOME_PARCEL = "home_parcel"
export const BUSINESS_PARCEL = "business_parcel"
export const RETURN_PARCEL = RETURN_PARCEL_OPTION

/**
 * Matkahuolto fulfillment provider. Offers pickup-point parcel, home delivery, business parcel
 * and return parcel options, checks the customer's pickup point against Matkahuolto at checkout,
 * and books and cancels shipments when the plugin's `booking` options are set.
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
  protected shipments_: Pick<ShipmentClient, "book" | "cancel">

  constructor({ logger }: InjectedDependencies, options: MatkahuoltoProviderOptions) {
    super()
    // Fails Medusa's startup with a readable message when the options are wrong.
    this.options_ = parseMatkahuoltoOptions(options)
    this.pickupPoints_ = getPickupPointClient(this.options_, logger)
    this.shipments_ = new ShipmentClient({ api: getMatkahuoltoApi(this.options_), logger })
  }

  async getFulfillmentOptions(): Promise<FulfillmentOption[]> {
    return [
      { id: PICKUP_POINT_PARCEL, name: OUTGOING_PRODUCTS.pickup_point_parcel.name },
      { id: HOME_PARCEL, name: OUTGOING_PRODUCTS.home_parcel.name },
      { id: BUSINESS_PARCEL, name: OUTGOING_PRODUCTS.business_parcel.name },
      { id: RETURN_PARCEL, name: "Matkahuolto return parcel", is_return: true },
    ]
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return isOutgoingProduct(data.id) || data.id === RETURN_PARCEL
  }

  /**
   * Saves on the shipping method which parcel to book: Medusa gives the provider only the
   * method's data when booking. For a pickup-point parcel, also checks the pickup point the
   * customer chose and stores Matkahuolto's details of it, so the order keeps the address even if
   * the point later closes. Home delivery and business parcels go to the shipping address.
   */
  async validateFulfillmentData(
    optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext
  ): Promise<Record<string, unknown>> {
    if (optionData.id === HOME_PARCEL || optionData.id === BUSINESS_PARCEL) {
      return { [PRODUCT_KEY]: optionData.id }
    }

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
    return { pickup_point_id: id, pickup_point: point, [PRODUCT_KEY]: PICKUP_POINT_PARCEL }
  }

  async canCalculate(_data: CreateShippingOptionDTO): Promise<boolean> {
    return false
  }

  /**
   * With the plugin's `booking` options, books the shipment with Matkahuolto. The label PDF is
   * returned in `data.matkahuolto_label_pdf`; the plugin's fulfillmentCreated hook moves it to the
   * File Module. Without `booking`, records the fulfillment in Medusa only: the merchant books the
   * shipment in Matkahuolto's own service.
   */
  async createFulfillment(
    data: Record<string, unknown>,
    items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
    order: Partial<FulfillmentOrderDTO> | undefined,
    fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>
  ): Promise<CreateFulfillmentResult> {
    const booking = this.options_.booking
    if (!booking) {
      return { data: { ...data, booked_with_matkahuolto: false }, labels: [] }
    }

    const product = methodProduct(data)
    if (!product) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This order's Matkahuolto shipping method doesn't say which parcel to book. Open the order " +
          'in the admin and choose "Work out services".'
      )
    }

    const pickupPointId = typeof data.pickup_point_id === "string" ? data.pickup_point_id : ""
    if (product === PICKUP_POINT_PARCEL && !pickupPointId) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This order has no Matkahuolto pickup point, so the shipment can't be booked"
      )
    }

    const saved = savedServices(data)
    if (!saved) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "This order's Matkahuolto additional services haven't been worked out yet, so the shipment " +
          'can\'t be booked. Open the order in the admin and choose "Work out services".'
      )
    }
    const services = servicesForProduct(product, saved)

    const weightKg = shipmentWeightKg(items, order as Parameters<typeof shipmentWeightKg>[1], booking.weightUnit)
    const address = fulfillment.delivery_address ?? ({} as Partial<FulfillmentDTO["delivery_address"]>)
    if (product !== PICKUP_POINT_PARCEL) {
      const missing = [
        [address.address_1, "street address"],
        [address.postal_code, "postal code"],
        [address.city, "city"],
      ].find(([value]) => !value?.trim())
      if (missing) {
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          `The shipping address has no ${missing[1]}, so the parcel can't be booked`
        )
      }
    }
    const customer = (order as { customer?: { email?: string | null } | null } | undefined)?.customer
    const orderNumber = (order as { custom_display_id?: string | null } | undefined)?.custom_display_id ?? order?.display_id

    const shipment = await this.shipments_.book(
      buildShipmentRequest({
        booking,
        product,
        pickupPointId,
        receiver: {
          name:
            [address.first_name, address.last_name].filter(Boolean).join(" ").trim() ||
            address.company ||
            "",
          company: address.company ?? undefined,
          phone: address.phone ?? undefined,
          email: order?.email ?? customer?.email ?? undefined,
          address: {
            street: [address.address_1, address.address_2].filter(Boolean).join(" "),
            postalCode: address.postal_code ?? "",
            city: address.city ?? "",
            country: address.country_code ?? "FI",
          },
        },
        reference: orderNumber === undefined || orderNumber === null ? "" : String(orderNumber),
        weightKg,
        services,
      })
    )

    return {
      data: {
        ...data,
        booked_with_matkahuolto: true,
        matkahuolto: {
          shipment_number: shipment.shipmentNumber,
          parcel_numbers: shipment.parcelNumbers,
          additional_services: services,
          product,
        },
        ...(shipment.label
          ? { matkahuolto_label_pdf: { file_name: shipment.label.fileName, base64: shipment.label.base64 } }
          : {}),
      },
      labels: [{ tracking_number: shipment.shipmentNumber, tracking_url: "", label_url: "" }],
    }
  }

  /**
   * Deletes a booked shipment with Matkahuolto. If Matkahuolto doesn't, the cancel fails and the
   * fulfillment stays, so a parcel on its way is never shown as cancelled.
   */
  async cancelFulfillment(data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const shipmentNumber = bookedShipmentNumber(data)
    if (shipmentNumber) {
      await this.shipments_.cancel(shipmentNumber)
    }
    return {}
  }

  /**
   * Medusa gives a return fulfillment no order or customer, which Matkahuolto needs, so the parcel
   * is not booked here: it is marked pending and booked by the plugin's `order.return_requested`
   * subscriber once the return exists. Without the plugin's `booking` options, the return is only
   * recorded in Medusa.
   */
  async createReturnFulfillment(fulfillment: Record<string, unknown>): Promise<CreateFulfillmentResult> {
    const option = fulfillment.shipping_option as { data?: Record<string, unknown> | null } | undefined
    if (option?.data?.id !== RETURN_PARCEL) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Returns through Matkahuolto need a return shipping option that uses the " +
          '"Matkahuolto return parcel" fulfillment option'
      )
    }
    if (!this.options_.booking) {
      return { data: { booked_with_matkahuolto: false }, labels: [] }
    }
    return { data: { matkahuolto_return: { status: "pending" } }, labels: [] }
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

/** The Matkahuolto shipment number stored on a fulfillment, if it was booked. */
export function bookedShipmentNumber(data: Record<string, unknown> | null | undefined): string | undefined {
  const booked = data?.matkahuolto
  if (typeof booked !== "object" || booked === null) return undefined
  const number = (booked as { shipment_number?: unknown }).shipment_number
  return typeof number === "string" && number !== "" ? number : undefined
}

function notImplemented(method: string): MedusaError {
  return new MedusaError(
    MedusaError.Types.NOT_ALLOWED,
    `Matkahuolto provider: ${method} not implemented yet`
  )
}

export default MatkahuoltoFulfillmentProviderService
