import { defineRouteConfig } from "@medusajs/admin-sdk"
import { DocumentText } from "@medusajs/icons"
import { Button, Checkbox, Container, Heading, Select, Table, Text, toast } from "@medusajs/ui"
import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { adminFetch, adminFetchBlob } from "../../lib/api"
import { type AdminLabelRow, downloadState, formatDate, initialSelection, labelsFileName } from "../../lib/labels"

type Filter = "false" | "all"

/** Saves a downloaded file under the given name. */
function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Matkahuolto labels of many orders, printed as one PDF. */
const MatkahuoltoLabelsPage = () => {
  const [filter, setFilter] = useState<Filter>("false")
  const [rows, setRows] = useState<AdminLabelRow[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (printed: Filter) => {
    try {
      const body = await adminFetch<{ labels: AdminLabelRow[] }>(`/admin/matkahuolto/labels?printed=${printed}`)
      setRows(body.labels)
      setSelected(initialSelection(body.labels))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The labels could not be loaded")
    }
  }, [])

  useEffect(() => {
    void load(filter)
  }, [filter, load])

  const printable = (rows ?? []).filter((row) => row.has_label)
  const allTicked = printable.length > 0 && printable.every((row) => selected.has(row.fulfillment_id))
  const state = downloadState(selected)

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected)
    if (checked) next.add(id)
    else next.delete(id)
    setSelected(next)
  }

  const toggleAll = (checked: boolean) =>
    setSelected(checked ? new Set(printable.map((row) => row.fulfillment_id)) : new Set())

  const download = async () => {
    setBusy(true)
    try {
      const pdf = await adminFetchBlob("/admin/matkahuolto/labels/print", {
        method: "POST",
        body: { fulfillment_ids: [...selected] },
      })
      saveFile(pdf, labelsFileName(new Date()))
      toast.success(selected.size === 1 ? "1 label downloaded" : `${selected.size} labels downloaded`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The labels could not be downloaded")
    } finally {
      setBusy(false)
      await load(filter)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
        <div>
          <Heading level="h1">Matkahuolto labels</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Shipments booked in the last 30 days. Downloaded labels are marked printed.
          </Text>
        </div>
        <div className="flex items-center gap-x-2">
          <div className="w-[160px]">
            <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
              <Select.Trigger>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="false">Not printed</Select.Item>
                <Select.Item value="all">All</Select.Item>
              </Select.Content>
            </Select>
          </div>
          <Button size="small" onClick={download} disabled={state.disabled || busy} isLoading={busy}>
            Download labels ({selected.size})
          </Button>
        </div>
      </div>
      {state.note && (
        <div className="px-6 py-2">
          <Text size="small" className="text-ui-fg-error">
            {state.note}
          </Text>
        </div>
      )}
      {rows !== null && rows.length === 0 ? (
        <div className="px-6 py-8">
          <Text size="small" className="text-ui-fg-subtle">
            {filter === "false" ? "Every label has been printed." : "No Matkahuolto shipments in the last 30 days."}
          </Text>
        </div>
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.HeaderCell className="w-[1%]">
                <Checkbox checked={allTicked} onCheckedChange={(checked) => toggleAll(checked === true)} aria-label="Tick all" />
              </Table.HeaderCell>
              <Table.HeaderCell>Order</Table.HeaderCell>
              <Table.HeaderCell>Customer</Table.HeaderCell>
              <Table.HeaderCell>Shipment</Table.HeaderCell>
              <Table.HeaderCell>Booked</Table.HeaderCell>
              <Table.HeaderCell>Label</Table.HeaderCell>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {(rows ?? []).map((row) => (
              <Table.Row key={row.fulfillment_id}>
                <Table.Cell>
                  <Checkbox
                    checked={selected.has(row.fulfillment_id)}
                    disabled={!row.has_label}
                    onCheckedChange={(checked) => toggle(row.fulfillment_id, checked === true)}
                    aria-label={`Tick order #${row.display_id}`}
                  />
                </Table.Cell>
                <Table.Cell>
                  <Link to={`/orders/${row.order_id}`} className="text-ui-fg-interactive hover:underline">
                    #{row.display_id}
                  </Link>
                </Table.Cell>
                <Table.Cell>{row.customer_name ?? "—"}</Table.Cell>
                <Table.Cell className="font-mono">{row.shipment_number}</Table.Cell>
                <Table.Cell>{formatDate(row.booked_at, { time: true })}</Table.Cell>
                <Table.Cell className="text-ui-fg-subtle">
                  {!row.has_label ? "No label stored" : row.printed_at ? `printed ${formatDate(row.printed_at)}` : "not printed"}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Matkahuolto labels",
  icon: DocumentText,
  nested: "/orders",
})

export default MatkahuoltoLabelsPage
