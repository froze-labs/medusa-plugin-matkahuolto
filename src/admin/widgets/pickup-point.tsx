import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Fragment, useState } from "react"
import { Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { type AdditionalServiceCode, serviceLabel } from "../../lib/additional-services"
import { adminFetch } from "../lib/api"
import { pickupPointsFromOrder, shipmentsFromOrder } from "../lib/pickup-point"
import { orderServices } from "../lib/services"

/**
 * Opens a fulfillment's label. The tab is opened before the request, so browsers don't block it
 * as a pop-up, and then sent to the short-lived download link.
 */
async function openLabel(fulfillmentId: string) {
  const tab = window.open("", "_blank")
  try {
    const body = await adminFetch(`/admin/matkahuolto/fulfillments/${fulfillmentId}/label`)
    if (typeof body.url !== "string") throw new Error("The label could not be loaded")
    if (tab) tab.location.href = body.url
    else window.location.href = body.url
  } catch (error) {
    tab?.close()
    toast.error(error instanceof Error ? error.message : "The label could not be loaded")
  }
}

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

const PickupPointWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const points = pickupPointsFromOrder(order)
  const shipments = shipmentsFromOrder(order as Parameters<typeof shipmentsFromOrder>[0])
  if (points.length === 0 && shipments.length === 0) return null

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Matkahuolto pickup point</Heading>
      </div>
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
      {points.length > 0 && <OrderServices orderId={order.id} saved={orderServices(order)} />}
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
