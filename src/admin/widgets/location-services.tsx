import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminStockLocation, DetailWidgetProps } from "@medusajs/framework/types"
import { useEffect, useState } from "react"
import { Container, Heading, Text } from "@medusajs/ui"
import { selectedServices, SERVICES_KEY } from "../../lib/additional-services"
import { ServiceCheckboxes } from "../components/service-checkboxes"
import { adminFetch } from "../lib/api"
import { type LocationOption, matkahuoltoOptionsOfLocation, servicesForOption, withServices } from "../lib/services"

const FIELDS = [
  "fulfillment_sets.service_zones.shipping_options.id",
  "fulfillment_sets.service_zones.shipping_options.name",
  "fulfillment_sets.service_zones.shipping_options.provider_id",
  "fulfillment_sets.service_zones.shipping_options.data",
].join(",")

const LocationServicesWidget = ({ data: location }: DetailWidgetProps<AdminStockLocation>) => {
  const [options, setOptions] = useState<LocationOption[]>([])

  useEffect(() => {
    adminFetch<{ stock_location: Parameters<typeof matkahuoltoOptionsOfLocation>[0] }>(
      `/admin/stock-locations/${location.id}?fields=${encodeURIComponent(FIELDS)}`
    )
      .then((body) => setOptions(matkahuoltoOptionsOfLocation(body.stock_location)))
      .catch(() => setOptions([]))
  }, [location.id])

  if (options.length === 0) return null

  const save = async (option: LocationOption, codes: Parameters<typeof withServices>[1]) => {
    const data = withServices(option.data, codes)
    await adminFetch(`/admin/shipping-options/${option.id}`, { method: "POST", body: { data } })
    setOptions((current) => current.map((o) => (o.id === option.id ? { ...o, data } : o)))
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Matkahuolto additional services</Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
          Added to every Matkahuolto parcel sent with this shipping option.
        </Text>
      </div>
      {options.map((option) => {
        const initial = selectedServices(option.data[SERVICES_KEY])
        return (
          <div key={option.id} className="px-6 py-4">
            <Text size="small" weight="plus" leading="compact" className="mb-2">
              {option.name}
            </Text>
            <ServiceCheckboxes
              key={initial.join()}
              id={`option-${option.id}`}
              initial={initial}
              codes={servicesForOption(option.data)}
              onSave={(codes) => save(option, codes)}
            />
          </div>
        )
      })}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "location.details.after",
})

export default LocationServicesWidget
