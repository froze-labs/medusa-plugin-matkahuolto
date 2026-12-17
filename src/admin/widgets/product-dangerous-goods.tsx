import { defineWidgetConfig } from "@medusajs/admin-sdk"
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types"
import { useState } from "react"
import { Button, Container, Heading, Input, Label, RadioGroup, Select, Text, toast } from "@medusajs/ui"
import { adminFetch } from "../lib/api"
import {
  DANGEROUS_GOODS_KEY,
  DANGEROUS_GOODS_TYPE_LABELS,
  dangerousGoodsFormProblems,
  dangerousGoodsFormState,
  dangerousGoodsSetting,
  type DangerousGoodsForm,
} from "../lib/dangerous-goods"

const Field = ({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}) => (
  <div className="flex flex-col gap-y-1">
    <Label htmlFor={id} size="small">
      {label}
    </Label>
    <Input id={id} size="small" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  </div>
)

const ProductDangerousGoodsWidget = ({ data: product }: DetailWidgetProps<AdminProduct>) => {
  const [initial] = useState(() => dangerousGoodsFormState(product.metadata?.[DANGEROUS_GOODS_KEY]))
  // Incomplete saved details count as unsaved, so they can be completed or cleared with Save.
  const [saved, setSaved] = useState<DangerousGoodsForm | null>(initial.incomplete ? null : initial.form)
  const [form, setForm] = useState<DangerousGoodsForm>(initial.form)
  const [saving, setSaving] = useState(false)
  const problems = dangerousGoodsFormProblems(form)
  const changed = JSON.stringify(form) !== JSON.stringify(saved)
  const set = (key: keyof DangerousGoodsForm) => (value: string) => setForm((current) => ({ ...current, [key]: value }))
  const id = (name: string) => `dg-${product.id}-${name}`

  const save = async () => {
    setSaving(true)
    try {
      // Only this key is sent: Medusa merges product metadata, so other keys stay as they are.
      await adminFetch(`/admin/products/${product.id}`, {
        method: "POST",
        body: { metadata: { [DANGEROUS_GOODS_KEY]: dangerousGoodsSetting(form) } },
      })
      setSaved(form)
      toast.success("Dangerous-goods details saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The details could not be saved")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">Matkahuolto dangerous goods</Heading>
        <Text size="small" leading="compact" className="text-ui-fg-subtle mt-1">
          Booked with Matkahuolto&apos;s LQ or VA service and these details. Dangerous goods go one parcel per
          shipment, and only within Finland.
        </Text>
      </div>
      <div className="flex flex-col gap-y-3 px-6 py-4">
        <RadioGroup value={form.type} onValueChange={(value) => set("type")(value)}>
          {(
            [
              ["none", "Not dangerous goods"],
              ["LQ", DANGEROUS_GOODS_TYPE_LABELS.LQ],
              ["VA", DANGEROUS_GOODS_TYPE_LABELS.VA],
            ] as const
          ).map(([value, label]) => (
            <div key={value} className="flex items-center gap-x-2">
              <RadioGroup.Item value={value} id={id(value)} />
              <Label htmlFor={id(value)} size="small">
                {label}
              </Label>
            </div>
          ))}
        </RadioGroup>
        {form.type !== "none" && (
          <>
            <Field id={id("un")} label="UN number" value={form.unCode} onChange={set("unCode")} placeholder="1266" />
            <Field id={id("class")} label="ADR class" value={form.adrClass} onChange={set("adrClass")} placeholder="3" />
            <div className="flex flex-col gap-y-1">
              <Label size="small">Packing group</Label>
              <Select size="small" value={form.packingGroup || "none"} onValueChange={(v) => set("packingGroup")(v === "none" ? "" : v)}>
                <Select.Trigger>
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {["none", "I", "II", "III"].map((group) => (
                    <Select.Item key={group} value={group}>
                      {group === "none" ? "None" : group}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
            <Field id={id("description")} label="Description" value={form.description} onChange={set("description")} />
            <Field id={id("technical")} label="Technical name (optional)" value={form.technicalName} onChange={set("technicalName")} />
            <div className="grid grid-cols-2 gap-x-2">
              <Field id={id("class1")} label="Additional class" value={form.additionalClass1} onChange={set("additionalClass1")} />
              <Field id={id("class2")} label="Second additional class" value={form.additionalClass2} onChange={set("additionalClass2")} />
            </div>
            <Field
              id={id("weight")}
              label="Hazardous weight per unit (kg)"
              value={form.weightPerUnitKg}
              onChange={set("weightPerUnitKg")}
              placeholder="0.5"
            />
          </>
        )}
        {saved === null && (
        <Text size="small" leading="compact" className="text-ui-fg-error">
          The saved dangerous-goods details are incomplete, so this product can&apos;t be booked with
          Matkahuolto. Complete them, or choose Not dangerous goods, and save.
        </Text>
      )}
      {changed && problems.length > 0 && (
          <Text size="small" leading="compact" className="text-ui-fg-error">
            {problems.join(". ")}.
          </Text>
        )}
        <div className="flex justify-end">
          <Button size="small" variant="secondary" onClick={save} isLoading={saving} disabled={!changed || problems.length > 0}>
            Save
          </Button>
        </div>
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.side.after",
})

export default ProductDangerousGoodsWidget
