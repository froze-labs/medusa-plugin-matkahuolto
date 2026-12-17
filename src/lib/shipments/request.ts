import { MedusaError } from "@medusajs/framework/utils"
import type { AdditionalServiceCode } from "../additional-services"
import type { BookingOptions } from "../options"
import { OUTGOING_PRODUCTS, type OutgoingProduct } from "./products"
import type { DangerousGoodsType } from "./dangerous-goods"
import type { HazardousMaterial } from "./hazardous-materials"
import { parcelVolumeM3, type ParcelInput } from "./parcels"

/** Matkahuolto's product code for a pickup-point parcel (Lähellä-paketti). */
export const PICKUP_POINT_PARCEL_PRODUCT = OUTGOING_PRODUCTS.pickup_point_parcel.code

/** Matkahuolto's product code for a return parcel from a customer in Finland. */
export const RETURN_PARCEL_PRODUCT = "81"

/** Matkahuolto's product code for a return parcel from a customer abroad. */
export const INTERNATIONAL_RETURN_PARCEL_PRODUCT = "91"

type Address = { streetAddress: string; postalCode: string; city: string; country: string }

type Party = {
  customerNumber?: string
  name: string
  phoneNumber?: string
  email?: string
  reference?: string
  address: Address
}

export type ShipmentRequest = {
  shipments: {
    productCode: string
    payerCode: "SENDER" | "RECEIVER"
    /** Asks Matkahuolto for a code the customer can give at a Matkahuolto point instead of a label. */
    requestActivationCode?: boolean
    labelSize: BookingOptions["labelSize"]
    parcelCount: number
    shipmentWeight: number
    /** Sent with several parcels, which Matkahuolto requires it for; inferred to be cubic metres. */
    shipmentVolume?: number
    parcels: { weight: number; hazardousMaterials?: HazardousMaterial[] }[]
    additionalServices?: { additionalServiceCode: AdditionalServiceCode | DangerousGoodsType }[]
    parties: {
      sender: Party
      receiver: Party
      destinationServicePoint?: { servicePointCode: string }
    }
  }[]
}

export type Receiver = {
  name: string
  phone?: string
  email?: string
  address: { street: string; postalCode: string; city: string; country: string }
}

/**
 * A booking of an outgoing shipment: one parcel weighing `weightKg`, or the packer's `parcels`
 * with their volume. Hazardous materials go on the single parcel: Matkahuolto wants them on every
 * parcel of a shipment, so dangerous goods are sent one parcel per shipment.
 *
 * Matkahuolto bills the sender, whose customer number goes on
 * the sender: with payer code SENDER that is what Matkahuolto accepts. Pickup-point products go to
 * the pickup point (the id from Matkahuolto's pickup-point search); the others go to the
 * receiver's address. Business parcels are addressed to the receiver's company when there is one.
 */
export function buildShipmentRequest(input: {
  booking: BookingOptions
  product: OutgoingProduct
  pickupPointId?: string
  receiver: Receiver & { company?: string }
  reference: string
  weightKg: number
  services: (AdditionalServiceCode | DangerousGoodsType)[]
  parcels?: ParcelInput[]
  hazardousMaterials?: HazardousMaterial[]
}): ShipmentRequest {
  const { booking, receiver, product } = input
  const several = (input.parcels?.length ?? 0) > 0
  const hazardous = input.hazardousMaterials ?? []
  if (several && hazardous.length > 0) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Dangerous goods can only be sent in a one-parcel shipment")
  }
  const parcels = several
    ? input.parcels!.map((parcel) => ({ weight: parcel.weight_kg }))
    : [{ weight: input.weightKg, ...(hazardous.length > 0 ? { hazardousMaterials: hazardous } : {}) }]
  const shipmentWeight = several
    ? Math.round(parcels.reduce((sum, parcel) => sum + parcel.weight, 0) * 1000) / 1000
    : input.weightKg
  const sender = booking.sender
  const pickupPointId = input.pickupPointId?.trim() ?? ""
  const info = OUTGOING_PRODUCTS[product]
  if (info.pickupPoint && !pickupPointId) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "A pickup-point parcel needs a pickup point")
  }
  const company = receiver.company?.trim() ?? ""
  const receiverName = info.toCompany && company ? company : receiver.name

  return {
    shipments: [
      {
        productCode: info.code,
        payerCode: "SENDER",
        labelSize: booking.labelSize,
        parcelCount: parcels.length,
        shipmentWeight,
        ...(several ? { shipmentVolume: parcelVolumeM3(input.parcels!) } : {}),
        parcels,
        ...(input.services.length > 0
          ? { additionalServices: input.services.map((code) => ({ additionalServiceCode: code })) }
          : {}),
        parties: {
          sender: withoutEmpty({
            customerNumber: booking.customerNumber,
            name: sender.name,
            phoneNumber: sender.phone,
            email: sender.email,
            reference: input.reference,
            address: {
              streetAddress: sender.streetAddress,
              postalCode: sender.postalCode,
              city: sender.city,
              country: sender.country,
            },
          }),
          receiver: withoutEmpty({
            name: receiverName,
            phoneNumber: receiver.phone,
            email: receiver.email,
            address: {
              streetAddress: receiver.address.street,
              postalCode: receiver.address.postalCode,
              city: receiver.address.city,
              country: receiver.address.country.toUpperCase(),
            },
          }),
          ...(info.pickupPoint ? { destinationServicePoint: { servicePointCode: pickupPointId } } : {}),
        },
      },
    ],
  }
}

/**
 * A booking of one return parcel from the customer to the shop. The shop pays as the receiver, so
 * its customer number goes on the receiver: that is what Matkahuolto accepts with payer code
 * RECEIVER. The customer may drop the parcel at any Matkahuolto point, so there is no destination
 * point. Matkahuolto gives an activation code with the label. A customer outside Finland sends an
 * international return.
 */
export function buildReturnRequest(input: {
  booking: BookingOptions
  /** The customer sending the parcel back. */
  customer: Receiver
  /** Where the parcel goes: the return's stock location. */
  shop: Receiver["address"]
  reference: string
  weightKg: number
}): ShipmentRequest {
  const { booking, customer, shop } = input
  const country = customer.address.country.trim().toUpperCase()
  return {
    shipments: [
      {
        productCode: country && country !== "FI" ? INTERNATIONAL_RETURN_PARCEL_PRODUCT : RETURN_PARCEL_PRODUCT,
        payerCode: "RECEIVER",
        requestActivationCode: true,
        labelSize: booking.labelSize,
        parcelCount: 1,
        shipmentWeight: input.weightKg,
        parcels: [{ weight: input.weightKg }],
        parties: {
          sender: withoutEmpty({
            name: customer.name,
            phoneNumber: customer.phone,
            email: customer.email,
            address: partyAddress(customer.address),
          }),
          receiver: withoutEmpty({
            customerNumber: booking.customerNumber,
            name: booking.sender.name,
            phoneNumber: booking.sender.phone,
            email: booking.sender.email,
            reference: input.reference,
            address: partyAddress(shop),
          }),
        },
      },
    ],
  }
}

function partyAddress(address: Receiver["address"]): Address {
  return {
    streetAddress: address.street,
    postalCode: address.postalCode,
    city: address.city,
    country: address.country.toUpperCase(),
  }
}

function withoutEmpty<T extends Record<string, unknown>>(party: T): T {
  return Object.fromEntries(
    Object.entries(party).filter(([, value]) => value !== undefined && value !== "")
  ) as T
}

type FulfillmentItem = {
  line_item_id?: string | null
  inventory_item_id?: string | null
  quantity?: unknown
}

type OrderItem = {
  id: string
  title?: string | null
  product_title?: string | null
  variant?: {
    weight?: number | null
    inventory_items?: { required_quantity?: unknown; inventory?: { id?: string } | null }[] | null
  } | null
}

/**
 * How many of each line item a fulfillment holds, by line item id. Medusa splits an inventory kit
 * into one fulfillment item per inventory item, with the quantity multiplied by that item's
 * required quantity: each line item is counted once.
 */
export function fulfilledLineQuantities(
  items: FulfillmentItem[],
  order: { items?: OrderItem[] | null } | undefined
): Map<string, number> {
  const orderItems = new Map((order?.items ?? []).map((item) => [item.id, item]))
  const quantities = new Map<string, number>()
  for (const item of items) {
    const lineItemId = item.line_item_id ?? ""
    if (quantities.has(lineItemId)) continue
    const kitPart = orderItems
      .get(lineItemId)
      ?.variant?.inventory_items?.find((part) => part.inventory?.id === item.inventory_item_id)
    const perUnit = item.inventory_item_id && kitPart ? toNumber(kitPart.required_quantity) || 1 : 1
    quantities.set(lineItemId, toNumber(item.quantity) / perUnit)
  }
  return quantities
}

/**
 * The parcel's weight in kilograms: each fulfilled line item's variant weight times the quantity
 * fulfilled. Refuses, naming the products, when a product has no weight, so a label never shows a
 * wrong weight.
 */
export function shipmentWeightKg(
  items: FulfillmentItem[],
  order: { items?: OrderItem[] | null } | undefined,
  weightUnit: BookingOptions["weightUnit"]
): number {
  const orderItems = new Map((order?.items ?? []).map((item) => [item.id, item]))
  const quantities = fulfilledLineQuantities(items, order)

  let total = 0
  const missing: string[] = []
  for (const [lineItemId, quantity] of quantities) {
    const orderItem = orderItems.get(lineItemId)
    const weight = orderItem?.variant?.weight
    if (typeof weight !== "number" || !(weight > 0)) {
      missing.push(orderItem?.product_title || orderItem?.title || lineItemId)
      continue
    }
    total += weight * quantity
  }

  if (missing.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Matkahuolto needs the parcel's weight. Set a weight on these products: ${missing.join(", ")}`
    )
  }
  const kg = weightUnit === "g" ? total / 1000 : total
  // Grams are precise enough, and avoid floating-point noise such as 0.30000000000000004.
  return Math.round(kg * 1000) / 1000
}

/** Medusa gives quantities as numbers, strings or BigNumber objects. */
export function toNumber(value: unknown): number {
  if (typeof value === "number") return value
  if (typeof value === "string") return Number(value)
  if (value && typeof value === "object" && "numeric" in value) {
    return Number((value as { numeric: unknown }).numeric)
  }
  return Number(value)
}
