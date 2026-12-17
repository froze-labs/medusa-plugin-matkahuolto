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
  servicesBlockingProduct,
  servicesForProduct,
} from "../../lib/shipments/products"
import { buildShipmentRequest, fulfilledLineQuantities, shipmentWeightKg } from "../../lib/shipments/request"
import { dangerousGoodsProblem, type DangerousItem } from "../../lib/shipments/dangerous-goods"
import { hazardousEntries } from "../../lib/shipments/hazardous-materials"
import { checkedDangerousGoods } from "../../lib/shipments/order-dangerous-goods"
import type { ParcelInput } from "../../lib/shipments/parcels"
import { parcelsSchema } from "../../lib/shipments/parcels-schema"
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
export const RETURN_PARCEL = RETURN_PARCEL_OPTION

/**
 * Matkahuolto fulfillment provider. Offers an option for each outgoing product (pickup-point,
 * home, business and XXS parcels in Finland, and pickup-point, business and home parcels abroad)
 * and a return parcel option, checks the customer's pickup point against Matkahuolto at checkout,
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
      ...Object.entries(OUTGOING_PRODUCTS).map(([id, product]) => ({ id, name: product.name })),
      { id: RETURN_PARCEL, name: "Matkahuolto return parcel", is_return: true },
    ]
  }

  async validateOption(data: Record<string, unknown>): Promise<boolean> {
    return isOutgoingProduct(data.id) || data.id === RETURN_PARCEL
  }

  /**
   * Saves on the shipping method which parcel to book: Medusa gives the provider only the
   * method's data when booking. For products that go to a pickup point, also checks the pickup
   * point the customer chose and stores Matkahuolto's details of it, so the order keeps the address
   * even if the point later closes. The other products go to the shipping address.
   */
  async validateFulfillmentData(
    optionData: Record<string, unknown>,
    data: Record<string, unknown>,
    _context: ValidateFulfillmentDataContext
  ): Promise<Record<string, unknown>> {
    // An option this plugin doesn't know is treated as a pickup-point parcel, as before.
    const product = isOutgoingProduct(optionData.id) ? optionData.id : PICKUP_POINT_PARCEL
    if (!OUTGOING_PRODUCTS[product].pickupPoint) {
      return { [PRODUCT_KEY]: product }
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
    return { pickup_point_id: id, pickup_point: point, [PRODUCT_KEY]: product }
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
    fulfillment: Partial<Omit<FulfillmentDTO, "provider_id" | "data" | "items">>,
    additionalData?: Record<string, unknown>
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
    const info = OUTGOING_PRODUCTS[product]
    if (info.pickupPoint && !pickupPointId) {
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
    if (servicesBlockingProduct(product, saved).length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Age verification isn't available for parcels sent abroad, so this order can't be booked as ${info.name}`
      )
    }
    const parcels = parcelsFromAdditionalData(additionalData)
    if (parcels && info.singleParcel) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${info.name} is always one parcel, so it can't be sent in several parcels`
      )
    }
    const dangerous = dangerousItemsOf(data, items, order)
    if (parcels && dangerous.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Dangerous goods can only be sent in a one-parcel shipment. Fulfil ${dangerous[0].title} on its own with ` +
          "Medusa's Create fulfillment."
      )
    }
    const dangerousProblem = dangerousGoodsProblem(product, dangerous)
    if (dangerousProblem) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, dangerousProblem)
    }
    const hazardousMaterials = hazardousEntries(dangerous)
    const dangerousTypes = (["VA", "LQ"] as const).filter((type) => dangerous.some((item) => item.goods.type === type))
    const services = [...servicesForProduct(product, saved), ...dangerousTypes]

    // With the packer's parcels, their weights are the shipment's: the products' weights aren't needed.
    const weightKg = parcels
      ? 0
      : shipmentWeightKg(items, order as Parameters<typeof shipmentWeightKg>[1], booking.weightUnit)
    const address = fulfillment.delivery_address ?? ({} as Partial<FulfillmentDTO["delivery_address"]>)
    if (!info.pickupPoint) {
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
    const country = (address.country_code?.trim() || "FI").toUpperCase()
    if (!info.international && country !== "FI") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${info.name} only goes to addresses in Finland, and this order ships to ${country}`
      )
    }
    if (info.international && country === "FI") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${info.name} goes abroad: choose a domestic Matkahuolto option for an address in Finland`
      )
    }
    const pointCountry = info.pickupPoint ? storedPickupPointCountry(data) : ""
    if (pointCountry && pointCountry !== country) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `The pickup point is in ${pointCountry}, but the order ships to ${country}`
      )
    }
    if (!parcels && info.maxWeightKg !== undefined && weightKg > info.maxWeightKg) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `The parcel weighs ${Number(weightKg.toFixed(3))} kg, over the ${info.maxWeightKg} kg limit of a ${info.name}`
      )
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
        ...(parcels ? { parcels } : {}),
        ...(hazardousMaterials.length > 0 ? { hazardousMaterials } : {}),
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
          parcel_count: parcels?.length ?? 1,
          ...(dangerousTypes.length > 0 ? { dangerous_goods: dangerousTypes } : {}),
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

/** The country of the pickup point stored at checkout, upper case; empty when none is stored. */
function storedPickupPointCountry(data: Record<string, unknown>): string {
  const point = data.pickup_point
  if (!point || typeof point !== "object") return ""
  const address = (point as { address?: unknown }).address
  const code = address && typeof address === "object" ? (address as { country_code?: unknown }).country_code : undefined
  return typeof code === "string" ? code.trim().toUpperCase() : ""
}

/** The packer's parcels sent with a fulfillment created from the plugin's admin route, if any. */
function parcelsFromAdditionalData(additionalData: Record<string, unknown> | undefined): ParcelInput[] | null {
  const sent = additionalData?.matkahuolto_parcels
  if (sent === undefined || sent === null) return null
  const result = parcelsSchema.safeParse(sent)
  if (!result.success) {
    const problems = result.error.issues.map((issue) => `${issue.path.join(".") || "parcels"}: ${issue.message}`)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `The parcels sent with this fulfillment aren't valid: ${problems.join("; ")}`
    )
  }
  return result.data
}

type DangerousOrderItem = {
  id: string
  product_id?: string | null
  title?: string | null
  product_title?: string | null
  variant?: { product?: { id?: string | null } | null } | null
}

/**
 * The fulfilled items that are dangerous goods, from the details copied onto the shipping method
 * right before booking. Refuses when they weren't copied in the last 15 minutes, or a product's
 * details are incomplete.
 */
function dangerousItemsOf(
  data: Record<string, unknown>,
  items: Partial<Omit<FulfillmentItemDTO, "fulfillment">>[],
  order: Partial<FulfillmentOrderDTO> | undefined
): DangerousItem[] {
  const saved = checkedDangerousGoods(data)
  if (!saved) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Matkahuolto couldn't check this order for dangerous goods. Create the fulfillment from the order page in the admin."
    )
  }
  const orderItems = new Map(
    (((order as { items?: DangerousOrderItem[] | null } | undefined)?.items ?? []) as DangerousOrderItem[]).map((item) => [
      item.id,
      item,
    ])
  )
  const quantities = fulfilledLineQuantities(items, order as Parameters<typeof fulfilledLineQuantities>[1])
  const dangerous: DangerousItem[] = []
  for (const [lineItemId, quantity] of quantities) {
    const orderItem = orderItems.get(lineItemId)
    // The line's own product id still names a product deleted since the order.
    const productId = orderItem?.product_id || orderItem?.variant?.product?.id
    const goods = productId ? saved[productId] : undefined
    if (!goods || !productId || !lineItemId) continue
    const title = orderItem?.product_title || orderItem?.title || productId
    if (goods === "invalid") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `${title} has incomplete Matkahuolto dangerous-goods details. Fix them on the product page and try again.`
      )
    }
    dangerous.push({ productId, title, quantity, goods })
  }
  return dangerous
}
