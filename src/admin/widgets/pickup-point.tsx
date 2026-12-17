import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Fragment, useEffect, useState } from "react"
import { Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { type AdditionalServiceCode, serviceLabel } from "../../lib/additional-services"
import type { MultiParcelPreparation } from "../../lib/shipments/multi-parcel"
import { MultiParcelDrawer } from "../components/multi-parcel-drawer"
import { adminFetch } from "../lib/api"
import { orderDangerousGoodsLines } from "../lib/dangerous-goods"
import { openLabel } from "../lib/open-label"
import {
  addressDeliveriesFromOrder,
  orderCardHeading,
  pickupPointsFromOrder,
  shipmentsFromOrder,
  showsOrderServices,
} from "../lib/pickup-point"
import { orderServices, servicesBlockingBooking } from "../lib/services"

const labels = (codes: string[]) => (codes.length > 0 ? codes.map(serviceLabel).join(", ") : "None")

/** The order's saved additional services, with a way to work them out when they're missing. */
const OrderServices = ({ orderId, saved }: { orderId: string; saved: AdditionalServiceCode[] | null }) => {
  const [services, setServices] = useState(saved)
  const [working, setWorking] = useState(false)

  const workOut = async () => {
    setWorking(true)
    try {
      const body = await adminFetch<{ services: AdditionalServiceCode[] }>(
        `/admin/matkahuolto/orders/${orderId}/services`,
        { method: "POST" }
      )
      setServices(body.services)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The services could not be worked out")
    } finally {
      setWorking(false)
    }
  }

  return (
    <div className="px-6 py-4">
      <Text size="small" weight="plus" leading="compact">
        Additional services
      </Text>
      {services ? (
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          {labels(services)}
        </Text>
      ) : (
        <div className="flex items-center justify-between gap-x-2">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Not worked out yet
          </Text>
          <Button size="small" variant="secondary" onClick={workOut} isLoading={working}>
            Work out services
          </Button>
        </div>
      )}
    </div>
  )
}

/** "Ship in several parcels", when the order's Matkahuolto shipment can go in several. */
const MultiParcel = ({ orderId }: { orderId: string }) => {
  const [preparation, setPreparation] = useState<MultiParcelPreparation | null>(null)
  useEffect(() => {
    adminFetch<MultiParcelPreparation>(`/admin/matkahuolto/orders/${orderId}/fulfillments`)
      .then(setPreparation)
      // Without booking set up, or without a Matkahuolto method, there is simply no button.
      .catch(() => setPreparation(null))
  }, [orderId])
  if (!preparation?.multi_parcel.available) return null
  return (
    <div className="flex items-center justify-between gap-x-2 px-6 py-4">
      <Text size="small" leading="compact" className="text-ui-fg-subtle">
        Packed in more than one box?
      </Text>
      <MultiParcelDrawer orderId={orderId} preparation={preparation} />
    </div>
  )
}

const PickupPointWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const points = pickupPointsFromOrder(order)
  const deliveries = addressDeliveriesFromOrder(order)
  const shipments = shipmentsFromOrder(order as Parameters<typeof shipmentsFromOrder>[0])
  if (points.length === 0 && deliveries.length === 0 && shipments.length === 0) return null

  const heading = orderCardHeading(order)
  const blocking = servicesBlockingBooking(order)
  const dangerousGoods = orderDangerousGoodsLines(order as Parameters<typeof orderDangerousGoodsLines>[0])

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">{heading}</Heading>
      </div>
      {points.length === 0 && deliveries.length > 0 && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Delivered to the order&apos;s shipping address.
          </Text>
        </div>
      )}
      {points.map((point) => (
        <div key={point.id} className="px-6 py-4">
          <Text size="small" weight="plus" leading="compact">
            {point.name || point.id}
          </Text>
          {point.street && (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {point.street}
            </Text>
          )}
          {(point.postalCode || point.city) && (
            <Text size="small" leading="compact" className="text-ui-fg-subtle">
              {[point.postalCode, point.city].filter(Boolean).join(" ")}
            </Text>
          )}
          {point.openingHours.length > 0 && (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3">
              {point.openingHours.map(({ day, hours }) => (
                <Fragment key={day}>
                  <Text asChild size="small" leading="compact" className="text-ui-fg-subtle">
                    <dt>{day}</dt>
                  </Text>
                  <Text asChild size="small" leading="compact" className="text-ui-fg-subtle">
                    <dd>{hours}</dd>
                  </Text>
                </Fragment>
              ))}
            </dl>
          )}
          <Text size="xsmall" leading="compact" className="text-ui-fg-muted mt-2">
            {point.type} · ID {point.id}
          </Text>
        </div>
      ))}
      {showsOrderServices(order) && <OrderServices orderId={order.id} saved={orderServices(order)} />}
      {dangerousGoods.length > 0 && (
        <div className="px-6 py-4">
          <Text size="small" weight="plus" leading="compact">
            Dangerous goods
          </Text>
          {dangerousGoods.map((line) => (
            <Text key={line} size="small" leading="compact" className="text-ui-fg-subtle">
              {line}
            </Text>
          ))}
        </div>
      )}
      {blocking.length > 0 && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-error">
            {labels(blocking)} isn&apos;t available for parcels sent abroad, so Matkahuolto can&apos;t book this
            parcel. Ship it another way, or cancel the order.
          </Text>
        </div>
      )}
      {(points.length > 0 || deliveries.length > 0) && <MultiParcel orderId={order.id} />}
      {shipments.length > 0 && (
        <div className="px-6 py-4">
          <Text size="small" weight="plus" leading="compact" className="mb-2">
            Matkahuolto shipments
          </Text>
          {shipments.map((shipment) => (
            <div key={shipment.fulfillmentId} className="flex items-center justify-between gap-x-2 py-1">
              <div>
                <Text
                  size="small"
                  leading="compact"
                  className={shipment.canceled ? "text-ui-fg-muted line-through" : "text-ui-fg-subtle"}
                >
                  {shipment.shipmentNumber}
                  {shipment.canceled ? " (cancelled)" : ""}
                </Text>
                {shipment.services.length > 0 && (
                  <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
                    {labels(shipment.services)}
                  </Text>
                )}
              </div>
              {shipment.hasLabel && !shipment.canceled && (
                <Button size="small" variant="secondary" onClick={() => openLabel(shipment.fulfillmentId)}>
                  Download label
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default PickupPointWidget
