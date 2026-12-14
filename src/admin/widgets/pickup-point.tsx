import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { Fragment } from "react"
import { Container, Heading, Text } from "@medusajs/ui"
import { pickupPointsFromOrder } from "../lib/pickup-point"

const PickupPointWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const points = pickupPointsFromOrder(order)
  if (points.length === 0) return null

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
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default PickupPointWidget
