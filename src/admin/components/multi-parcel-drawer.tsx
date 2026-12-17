import { useEffect, useMemo, useState } from "react"
import { Button, Checkbox, Drawer, Input, Label, Select, Text, toast } from "@medusajs/ui"
import { MAX_PARCELS, parcelVolumeM3, type ParcelInput } from "../../lib/shipments/parcels"
import type { MultiParcelPreparation } from "../../lib/shipments/multi-parcel"
import { adminFetch } from "../lib/api"
import { defaultParcelWeights, multiParcelProblems } from "../lib/multi-parcel"

type ParcelText = { weight: string; length: string; width: string; height: string }

const num = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : Number.NaN)
const toParcel = (p: ParcelText): ParcelInput => ({
  weight_kg: num(p.weight),
  length_cm: num(p.length),
  width_cm: num(p.width),
  height_cm: num(p.height),
})

/** "Ship in several parcels": the packer chooses items, parcel count, weights and box sizes. */
export const MultiParcelDrawer = ({ orderId, preparation }: { orderId: string; preparation: MultiParcelPreparation }) => {
  const [open, setOpen] = useState(false)
  const [quantities, setQuantities] = useState<Record<string, number>>(() =>
    Object.fromEntries(preparation.items.map((item) => [item.id, item.quantity]))
  )
  const [count, setCount] = useState(2)
  const [parcels, setParcels] = useState<ParcelText[]>([])
  const [location, setLocation] = useState(preparation.locations[0]?.id ?? "")
  const [saving, setSaving] = useState(false)

  const chosen = preparation.items.map((item) => ({ ...item, quantity: quantities[item.id] ?? 0 }))
  const chosenKey = JSON.stringify(quantities)

  // New default weights whenever the items or the parcel count change; box sizes are kept.
  useEffect(() => {
    const weights = defaultParcelWeights(chosen.filter((i) => i.quantity > 0), count)
    setParcels((current) =>
      weights.map((weight, index) => ({
        length: current[index]?.length ?? current[0]?.length ?? "",
        width: current[index]?.width ?? current[0]?.width ?? "",
        height: current[index]?.height ?? current[0]?.height ?? "",
        weight: weight === null ? "" : String(weight),
      }))
    )
  }, [chosenKey, count])

  const inputs = parcels.map(toParcel)
  const problems = [...multiParcelProblems({ items: chosen, parcels: inputs }), ...(location ? [] : ["Choose a stock location"])]
  const totalKg = inputs.reduce((sum, p) => sum + (Number.isFinite(p.weight_kg) ? p.weight_kg : 0), 0)
  const volume = useMemo(
    () => (inputs.every((p) => [p.length_cm, p.width_cm, p.height_cm].every((v) => v > 0)) ? parcelVolumeM3(inputs) : null),
    [JSON.stringify(inputs)]
  )
  const setParcel = (index: number, key: keyof ParcelText, value: string) =>
    setParcels((current) => current.map((p, i) => (i === index ? { ...p, [key]: value } : p)))

  const submit = async () => {
    setSaving(true)
    try {
      await adminFetch(`/admin/matkahuolto/orders/${orderId}/fulfillments`, {
        method: "POST",
        body: {
          location_id: location,
          items: chosen.filter((i) => i.quantity > 0).map(({ id, quantity }) => ({ id, quantity })),
          parcels: inputs,
        },
      })
      toast.success(`Booked with Matkahuolto in ${count} parcels`)
      setOpen(false)
      // The widget can't reach the admin's own data cache, so the page is reloaded to show the fulfillment.
      window.location.reload()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The fulfillment could not be created")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Drawer open={open} onOpenChange={setOpen}>
      <Drawer.Trigger asChild>
        <Button size="small" variant="secondary">
          Ship in several parcels
        </Button>
      </Drawer.Trigger>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>Ship in several parcels</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-6 overflow-y-auto">
          <Text size="small" className="text-ui-fg-subtle">
            {preparation.product_name}: one shipment, one label page per parcel.
          </Text>
          <div className="flex flex-col gap-y-1">
            <Label size="small">Stock location</Label>
            <Select size="small" value={location} onValueChange={setLocation}>
              <Select.Trigger>
                <Select.Value placeholder="Choose a location" />
              </Select.Trigger>
              <Select.Content>
                {preparation.locations.map((l) => (
                  <Select.Item key={l.id} value={l.id}>
                    {l.name}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select>
          </div>
          <div className="flex flex-col gap-y-2">
            <Label size="small">Items</Label>
            {preparation.items.map((item) => (
              <div key={item.id} className="flex items-center gap-x-2">
                <Checkbox
                  id={`mp-${item.id}`}
                  checked={(quantities[item.id] ?? 0) > 0}
                  onCheckedChange={(on) => setQuantities((q) => ({ ...q, [item.id]: on === true ? item.quantity : 0 }))}
                />
                <Label htmlFor={`mp-${item.id}`} size="small" className="flex-1">
                  {item.title}
                  {item.dangerous ? " (dangerous goods)" : ""}
                </Label>
                <Input
                  size="small"
                  type="number"
                  className="w-20"
                  min={0}
                  max={item.quantity}
                  value={quantities[item.id] ?? 0}
                  onChange={(e) =>
                    setQuantities((q) => ({ ...q, [item.id]: Math.max(0, Math.min(item.quantity, Math.floor(Number(e.target.value) || 0))) }))
                  }
                />
                <Text size="small" className="text-ui-fg-subtle">
                  of {item.quantity}
                </Text>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-y-1">
            <Label htmlFor="mp-count" size="small">
              Parcels (2–{MAX_PARCELS})
            </Label>
            <Input
              id="mp-count"
              size="small"
              type="number"
              className="w-20"
              min={2}
              max={MAX_PARCELS}
              value={count}
              onChange={(e) => setCount(Math.max(2, Math.min(MAX_PARCELS, Math.floor(Number(e.target.value) || 2))))}
            />
          </div>
          <div className="flex flex-col gap-y-2">
            {parcels.map((parcel, index) => (
              <div key={index} className="grid grid-cols-[auto_5rem_auto_4rem_4rem_4rem_auto] items-center gap-x-2">
                <Text size="small">Parcel {index + 1}</Text>
                <Input size="small" aria-label={`Parcel ${index + 1} weight in kg`} value={parcel.weight} onChange={(e) => setParcel(index, "weight", e.target.value)} />
                <Text size="small" className="text-ui-fg-subtle">kg · box</Text>
                <Input size="small" aria-label={`Parcel ${index + 1} length in cm`} value={parcel.length} onChange={(e) => setParcel(index, "length", e.target.value)} />
                <Input size="small" aria-label={`Parcel ${index + 1} width in cm`} value={parcel.width} onChange={(e) => setParcel(index, "width", e.target.value)} />
                <Input size="small" aria-label={`Parcel ${index + 1} height in cm`} value={parcel.height} onChange={(e) => setParcel(index, "height", e.target.value)} />
                <Text size="small" className="text-ui-fg-subtle">cm</Text>
              </div>
            ))}
            <Text size="small" className="text-ui-fg-subtle">
              Total {Number(totalKg.toFixed(3))} kg{volume !== null ? ` · volume ${volume} m³` : ""}
            </Text>
          </div>
          {problems.length > 0 && (
            <Text size="small" className="text-ui-fg-error">
              {problems.join(". ")}.
            </Text>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Drawer.Close asChild>
            <Button size="small" variant="secondary">
              Cancel
            </Button>
          </Drawer.Close>
          <Button size="small" onClick={submit} isLoading={saving} disabled={problems.length > 0}>
            Create fulfillment and book
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
