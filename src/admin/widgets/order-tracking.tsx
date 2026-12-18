import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { useCallback, useEffect, useState } from "react"
import { Badge, Button, Container, Heading, Text, toast } from "@medusajs/ui"
import { adminFetch } from "../lib/api"
import { trackingBadgeColor, trackingStatusLabel, visibleShipments, type TrackingBody } from "../lib/tracking"

/** The order's Matkahuolto shipments with their tracking events, and "Check now". */
const OrderTrackingWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const [body, setBody] = useState<TrackingBody | null>(null)
  const [busy, setBusy] = useState(false)
  const path = `/admin/matkahuolto/orders/${order.id}/tracking`

  const load = useCallback(async () => {
    try {
      setBody(await adminFetch<TrackingBody>(path))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Matkahuolto tracking could not be loaded")
    }
  }, [path])

  useEffect(() => {
    void load()
  }, [load])

  const checkNow = async () => {
    setBusy(true)
    try {
      setBody(await adminFetch<TrackingBody>(path, { method: "POST" }))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Tracking could not be checked")
    } finally {
      setBusy(false)
    }
  }

  const shipments = body ? visibleShipments(body.shipments) : []
  if (!body || shipments.length === 0) return null

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-2 px-6 py-4">
        <Heading level="h2">Matkahuolto tracking</Heading>
        <Button size="small" variant="secondary" isLoading={busy} disabled={!body.configured || busy} onClick={checkNow}>
          Check now
        </Button>
      </div>
      {!body.configured && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-subtle">
            Tracking isn't set up. Add the tracking username and password to the plugin's options to see parcel
            events here.
          </Text>
        </div>
      )}
      {shipments.map((shipment) => (
        <div key={shipment.fulfillment_id} className="flex flex-col gap-y-2 px-6 py-4">
          <div className="flex items-center justify-between gap-x-2">
            <Text size="small" weight="plus" leading="compact">
              {shipment.shipment_number}
              {shipment.parcel_count > 1 ? ` · ${shipment.parcel_count} parcels` : ""}
            </Text>
            <Badge size="2xsmall" color={trackingBadgeColor(shipment.status)}>
              {trackingStatusLabel(shipment.status)}
            </Badge>
          </div>
          {shipment.events.length > 0 && (
            <ul className="flex flex-col gap-y-1">
              {shipment.events.map((event, index) => (
                <li key={`${event.occurred_at}-${event.code}-${index}`} className="flex flex-col">
                  <Text size="small" leading="compact">
                    {event.description}
                    {event.place ? ` · ${event.place}` : ""}
                  </Text>
                  <Text size="xsmall" leading="compact" className="text-ui-fg-subtle">
                    {new Date(event.occurred_at).toLocaleString()}
                    {shipment.parcel_count > 1 && event.parcel_number ? ` · ${event.parcel_number}` : ""}
                  </Text>
                </li>
              ))}
            </ul>
          )}
          {shipment.last_updated_at && (
            <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
              Last updated {new Date(shipment.last_updated_at).toLocaleString()}
            </Text>
          )}
        </div>
      ))}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderTrackingWidget
