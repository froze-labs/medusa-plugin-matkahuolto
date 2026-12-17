import { evenSplitKg, MAX_PARCELS, type ParcelInput } from "../../lib/shipments/parcels"

/** Default parcel weights: the chosen items' weight split evenly, or all blank if a weight is unknown. */
export function defaultParcelWeights(items: { quantity: number; weight_kg: number | null }[], count: number): (number | null)[] {
  if (items.some((item) => item.weight_kg === null)) return Array.from({ length: count }, () => null)
  const total = items.reduce((sum, item) => sum + item.quantity * (item.weight_kg ?? 0), 0)
  return evenSplitKg(total, count)
}

const positive = (value: number) => Number.isFinite(value) && value > 0

/** What stops the drawer creating the fulfillment; empty when it can. */
export function multiParcelProblems(state: {
  items: { id: string; title: string; quantity: number; dangerous: boolean }[]
  parcels: ParcelInput[]
}): string[] {
  const chosen = state.items.filter((item) => item.quantity > 0)
  if (chosen.length === 0) return ["Choose at least one item"]
  const dangerous = chosen.find((item) => item.dangerous)
  if (dangerous) {
    return [
      `Dangerous goods can only be sent in a one-parcel shipment. Fulfil ${dangerous.title} on its own with Medusa's Create fulfillment.`,
    ]
  }
  if (state.parcels.length < 2 || state.parcels.length > MAX_PARCELS) return [`Choose 2 to ${MAX_PARCELS} parcels`]
  const problems: string[] = []
  state.parcels.forEach((parcel, index) => {
    if (!positive(parcel.weight_kg)) problems.push(`Parcel ${index + 1} needs a weight`)
    if (![parcel.length_cm, parcel.width_cm, parcel.height_cm].every(positive)) problems.push(`Parcel ${index + 1} needs its box size`)
  })
  return problems
}
