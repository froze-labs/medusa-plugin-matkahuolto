import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { useCallback, useEffect, useState } from "react"
import { Badge, Button, Container, Heading, Text, toast, usePrompt } from "@medusajs/ui"
import { adminFetch } from "../lib/api"
import { openLabel } from "../lib/open-label"
import { returnActions, returnStatusLabel, type ReturnParcelEntry } from "../lib/returns"

const badgeColor = (entry: ReturnParcelEntry) =>
  entry.canceled ? "grey" : entry.status === "booked" ? "green" : entry.status === "failed" ? "red" : "orange"

/** The order's Matkahuolto return parcels: activation code, label, Book again and cancel. */
const OrderReturnsWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const [entries, setEntries] = useState<ReturnParcelEntry[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const prompt = usePrompt()

  const load = useCallback(async () => {
    try {
      const body = await adminFetch<{ returns: ReturnParcelEntry[] }>(`/admin/matkahuolto/orders/${order.id}/returns`)
      setEntries(body.returns)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Matkahuolto returns could not be loaded")
    }
  }, [order.id])

  useEffect(() => {
    void load()
  }, [load])

  const run = async (entry: ReturnParcelEntry, action: () => Promise<unknown>, failure: string) => {
    setBusy(entry.fulfillment_id)
    try {
      await action()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : failure)
    } finally {
      setBusy(null)
      await load()
    }
  }

  const bookAgain = (entry: ReturnParcelEntry) =>
    run(entry, () => adminFetch(`/admin/matkahuolto/returns/${entry.return_id}/book`, { method: "POST" }), "The return parcel could not be booked")

  const cancel = async (entry: ReturnParcelEntry) => {
    const confirmed = await prompt({
      title: "Cancel the return parcel?",
      description:
        "The booking is deleted in Matkahuolto, and the customer's activation code and label stop working. " +
        "After that you can cancel the return itself.",
      confirmText: "Cancel parcel",
      cancelText: "Keep it",
    })
    if (!confirmed) return
    await run(entry, () => adminFetch(`/admin/fulfillments/${entry.fulfillment_id}/cancel`, { method: "POST" }), "The return parcel could not be cancelled")
  }

  if (entries.length === 0) return null

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Matkahuolto returns</Heading>
      </div>
      {entries.map((entry) => {
        const actions = returnActions(entry)
        return (
          <div key={entry.fulfillment_id} className="flex flex-col gap-y-2 px-6 py-4">
            <div className="flex items-center justify-between gap-x-2">
              <Text size="small" weight="plus" leading="compact">
                {entry.shipment_number ?? "Return parcel"}
              </Text>
              <Badge size="2xsmall" color={badgeColor(entry)}>
                {returnStatusLabel(entry)}
              </Badge>
            </div>
            {entry.activation_code && !entry.canceled && (
              <Text size="small" leading="compact" className="text-ui-fg-subtle">
                Activation code: <span className="font-mono">{entry.activation_code}</span>
              </Text>
            )}
            {entry.error && !entry.canceled && (
              <Text size="small" leading="compact" className="text-ui-fg-error">
                {entry.error}
              </Text>
            )}
            {(actions.canDownload || actions.canBookAgain || actions.canCancel) && (
              <div className="flex flex-wrap gap-2">
                {actions.canDownload && (
                  <Button size="small" variant="secondary" onClick={() => openLabel(entry.fulfillment_id)}>
                    Download label
                  </Button>
                )}
                {actions.canBookAgain && (
                  <Button size="small" variant="secondary" isLoading={busy === entry.fulfillment_id} onClick={() => bookAgain(entry)}>
                    Book again
                  </Button>
                )}
                {actions.canCancel && (
                  <Button size="small" variant="transparent" disabled={busy !== null} onClick={() => cancel(entry)}>
                    Cancel return parcel
                  </Button>
                )}
              </div>
            )}
          </div>
        )
      })}
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderReturnsWidget
