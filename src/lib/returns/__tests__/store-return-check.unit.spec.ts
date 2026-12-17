import { MedusaError } from "@medusajs/framework/utils"
import type { MatkahuoltoOptions } from "../../options"
import { checkStoreReturn } from "../store-return-check"

const base: MatkahuoltoOptions = { clientId: "fake-client-id", clientSecret: "fake-client-secret", environment: "test" }
const booking = {
  customerNumber: "1234567",
  sender: { name: "Testikauppa Oy", streetAddress: "Testikatu 1", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
  weightUnit: "g" as const,
  labelSize: "PDF_10x15" as const,
}
const allowed: MatkahuoltoOptions = { ...base, booking, returns: { allowCustomerReturns: true } }

const order = {
  id: "order_1",
  shipping_address: { address_1: "Koekatu 2", postal_code: "00990", city: "Esimerkkilä", country_code: "fi" },
  items: [{ id: "item_1", title: "Paita", product_title: "Testipaita", variant: { weight: 400 } }],
}
const body = { order_id: "order_1", items: [{ id: "item_1", quantity: 1 }], return_shipping: { option_id: "so_r" } }

function query(option: Record<string, unknown>, orderRecord: Record<string, unknown> = order) {
  return {
    graph: jest.fn(async ({ entity }: { entity: string }) => ({
      data: entity === "shipping_option" ? [option] : [orderRecord],
    })),
  }
}
const returnOption = { id: "so_r", provider_id: "matkahuolto_matkahuolto", data: { id: "return_parcel" } }

async function error(promise: Promise<unknown>): Promise<MedusaError> {
  try {
    await promise
  } catch (e) {
    return e as MedusaError
  }
  throw new Error("expected a refusal")
}

describe("checkStoreReturn", () => {
  it("lets returns with another provider's option through", async () => {
    const q = query({ id: "so_r", provider_id: "manual_manual", data: {} })
    await expect(checkStoreReturn(body, { query: q, options: base })).resolves.toBeUndefined()
  })

  it("refuses a Matkahuolto return when customers may not start returns", async () => {
    const e = await error(checkStoreReturn(body, { query: query(returnOption), options: { ...base, booking } }))
    expect(e.type).toBe(MedusaError.Types.NOT_ALLOWED)
    expect(e.message).toBe(
      "This shop doesn't accept returns through Matkahuolto in the storefront. Please contact the shop."
    )
  })

  it("accepts a Matkahuolto return when customers may start returns and everything is in place", async () => {
    await expect(checkStoreReturn(body, { query: query(returnOption), options: allowed })).resolves.toBeUndefined()
  })

  it("refuses a return whose products have no weight, naming them", async () => {
    const noWeight = { ...order, items: [{ ...order.items[0], variant: { weight: null } }] }
    const e = await error(checkStoreReturn(body, { query: query(returnOption, noWeight), options: allowed }))
    expect(e.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(e.message).toContain("Testipaita")
  })

  it("refuses a return whose order has no shipping address", async () => {
    const e = await error(
      checkStoreReturn(body, { query: query(returnOption, { ...order, shipping_address: null }), options: allowed })
    )
    expect(e.type).toBe(MedusaError.Types.INVALID_DATA)
    expect(e.message).toContain("address")
  })

  it("doesn't check weights or address when booking is not set up", async () => {
    const q = query(returnOption, { ...order, shipping_address: null })
    await expect(
      checkStoreReturn(body, { query: q, options: { ...base, returns: { allowCustomerReturns: true } } })
    ).resolves.toBeUndefined()
  })

  it("leaves a malformed body to Medusa's own validation", async () => {
    const q = query(returnOption)
    await expect(checkStoreReturn({}, { query: q, options: base })).resolves.toBeUndefined()
    expect(q.graph).not.toHaveBeenCalled()
  })
})
