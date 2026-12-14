import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import { useState } from "react"
import { Container, Heading, Text } from "@medusajs/ui"
import { selectedServices, SERVICES_KEY } from "../../lib/additional-services"
import { ServiceCheckboxes } from "../components/service-checkboxes"
import { adminFetch } from "../lib/api"
import { withServices } from "../lib/services"

const ProductServicesWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const [metadata, setMetadata] = useState(product.metadata ?? {})
  const initial = selectedServices(metadata[SERVICES_KEY])

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Matkahuolto additional services</Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
          Added to Matkahuolto parcels that contain this product.
        </Text>
      </div>
      <div className="px-6 py-4">
        <ServiceCheckboxes
          key={initial.join()}
          id={`product-${product.id}`}
          initial={initial}
          onSave={async (codes) => {
            const next = withServices(metadata, codes)
            await adminFetch(`/admin/products/${product.id}`, { method: "POST", body: { metadata: next } })
            setMetadata(next)
          }}
        />
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.side.after",
})

export default ProductServicesWidget
