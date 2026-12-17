import { useState } from "react"
import { Button, Checkbox, Label, Text, toast } from "@medusajs/ui"
import { ADDITIONAL_SERVICES, type AdditionalServiceCode } from "../../lib/additional-services"

type Props = {
  /** Unique per form on the page, for the checkboxes' ids. */
  id: string
  initial: AdditionalServiceCode[]
  /** The services to offer; all of them when left out. */
  codes?: AdditionalServiceCode[]
  onSave: (codes: AdditionalServiceCode[]) => Promise<void>
}

/** A checkbox per Matkahuolto additional service, saved with one button. */
export const ServiceCheckboxes = ({ id, initial, codes: offered, onSave }: Props) => {
  const [codes, setCodes] = useState<AdditionalServiceCode[]>(initial)
  const [saving, setSaving] = useState(false)
  const changed = codes.join() !== initial.join()

  const toggle = (code: AdditionalServiceCode, on: boolean) =>
    setCodes((current) =>
      ADDITIONAL_SERVICES.map((s) => s.code).filter((c) => (c === code ? on : current.includes(c)))
    )

  const save = async () => {
    setSaving(true)
    try {
      await onSave(codes)
      toast.success("Matkahuolto additional services saved")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The services could not be saved")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-y-2">
      {ADDITIONAL_SERVICES.filter(({ code }) => !offered || offered.includes(code)).map(({ code, label }) => (
        <div key={code} className="flex items-center gap-x-2">
          <Checkbox
            id={`${id}-${code}`}
            checked={codes.includes(code)}
            onCheckedChange={(checked) => toggle(code, checked === true)}
          />
          <Label htmlFor={`${id}-${code}`} size="small">
            {label}
          </Label>
        </div>
      ))}
      <div className="flex items-center justify-end gap-x-2 pt-1">
        {changed && (
          <Text size="xsmall" leading="compact" className="text-ui-fg-muted">
            Unsaved changes
          </Text>
        )}
        <Button size="small" variant="secondary" onClick={save} isLoading={saving} disabled={!changed}>
          Save
        </Button>
      </div>
    </div>
  )
}
