import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Container, Text } from "@medusajs/ui"
import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { adminFetch } from "../lib/api"
import type { AdminLabelRow } from "../lib/labels"

/** Above the order list: how many Matkahuolto labels aren't printed yet, with a link to print them. */
const OrderListLabelsWidget = () => {
  const [count, setCount] = useState(0)

  useEffect(() => {
    adminFetch<{ labels: AdminLabelRow[] }>("/admin/matkahuolto/labels?printed=false")
      .then((body) => setCount(body.labels.filter((row) => row.has_label).length))
      .catch(() => setCount(0))
  }, [])

  if (count === 0) return null

  return (
    <Container className="flex items-center justify-between px-6 py-3">
      <Text size="small" leading="compact">
        {count === 1 ? "1 Matkahuolto label not printed" : `${count} Matkahuolto labels not printed`}
      </Text>
      <Link to="/matkahuolto-labels" className="text-ui-fg-interactive txt-compact-small-plus hover:underline">
        Print labels
      </Link>
    </Container>
  )
}

export const config = defineWidgetConfig({ zone: "order.list.before" })

export default OrderListLabelsWidget
