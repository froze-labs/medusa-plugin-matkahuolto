import type { MatkahuoltoOptions } from "../../options"
import { bookReturn, RETURN_BOOKED_EVENT, type ReturnBookingDeps } from "../book-return"

// Made-up shop, customer and order.
const options: MatkahuoltoOptions = {
  clientId: "fake-client-id",
  clientSecret: "fake-client-secret",
  environment: "test",
  booking: {
    customerNumber: "1234567",
    sender: { name: "Testikauppa Oy", streetAddress: "Testikatu 1", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
    weightUnit: "g",
    labelSize: "PDF_10x15",
  },
}

const shippingAddress = {
  first_name: "Teppo",
  last_name: "Testaaja",
  address_1: "Koekatu 2",
  postal_code: "00990",
  city: "Esimerkkilä",
  country_code: "fi",
  phone: "0401111111",
}

function returnRecord(overrides: Record<string, unknown> = {}, fulfillment: Record<string, unknown> = {}) {
  return {
    id: "ret_1",
    order_id: "order_1",
    claim_id: null,
    exchange_id: null,
    items: [{ item_id: "item_1", quantity: 2 }],
    fulfillments: [
      {
        id: "ful_1",
        provider_id: "matkahuolto_matkahuolto",
        canceled_at: null,
        data: { matkahuolto_return: { status: "pending" } },
        delivery_address: { address_1: "Varastotie 5", postal_code: "00980", city: "Esimerkkilä", country_code: "fi" },
        ...fulfillment,
      },
    ],
    order: {
      id: "order_1",
      display_id: 1001,
      email: "teppo@example.com",
      shipping_address: shippingAddress,
      items: [{ id: "item_1", title: "Paita", product_title: "Testipaita", variant: { weight: 400 } }],
    },
    ...overrides,
  }
}

const booked = {
  shipmentNumber: "MH000000001FI",
  parcelNumbers: ["MH000000001FI"],
  activationCode: "7654321",
  label: { fileName: "MH000000001FI.pdf", base64: "JVBERi0xLjQK" },
}

function deepMerge(target: Record<string, unknown>, source: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...target }
  for (const [key, value] of Object.entries(source)) {
    const current = out[key]
    out[key] =
      value && typeof value === "object" && !Array.isArray(value) && current && typeof current === "object" && !Array.isArray(current)
        ? deepMerge(current as Record<string, unknown>, value as Record<string, unknown>)
        : value
  }
  return out
}

function deps(record: Record<string, unknown> | undefined, overrides: Partial<ReturnBookingDeps> = {}) {
  // What the fulfillment module holds: updates are kept so a re-read inside the lock sees them.
  const stored = new Map<string, Record<string, unknown>>()
  for (const f of ((record?.fulfillments ?? []) as { id: string; data: Record<string, unknown> }[])) {
    stored.set(f.id, f.data)
  }
  const d = {
    // Medusa can't load an order's items through a return, so the order is read on its own.
    query: {
      graph: jest.fn(async ({ entity }: { entity: string }) => {
        if (!record) return { data: [] }
        const { order, ...ret } = record as Record<string, unknown>
        return { data: entity === "return" ? [ret] : entity === "order" && order ? [order] : [] }
      }),
    },
    fulfillments: {
      retrieveFulfillment: jest.fn(async (id: string) => ({ id, data: stored.get(id) ?? null })),
      // Medusa merges JSON objects on update: a key left out keeps its old value.
      updateFulfillment: jest.fn(async (id: string, { data }: { data: Record<string, unknown> }) => {
        const merged = deepMerge(stored.get(id) ?? {}, data)
        stored.set(id, merged)
        return { id, data: merged }
      }),
    },
    files: { createFiles: jest.fn().mockResolvedValue({ id: "file_1" }) },
    locking: { execute: jest.fn(async (_key: string, job: () => Promise<unknown>) => job()) },
    events: { emit: jest.fn().mockResolvedValue(undefined) },
    shipments: { book: jest.fn().mockResolvedValue(booked) },
    options,
    ...overrides,
  }
  return { deps: d as unknown as ReturnBookingDeps, mocks: d as any, stored }
}

describe("bookReturn", () => {
  it("books a return parcel from the customer to the return's stock location", async () => {
    const { deps: d, mocks } = deps(returnRecord())

    await expect(bookReturn("ret_1", d)).resolves.toEqual([{ fulfillment_id: "ful_1", status: "booked" }])

    const request = mocks.shipments.book.mock.calls[0][0].shipments[0]
    expect(request).toMatchObject({ productCode: "81", payerCode: "RECEIVER", requestActivationCode: true, shipmentWeight: 0.8 })
    expect(request.parties.sender).toMatchObject({
      name: "Teppo Testaaja",
      email: "teppo@example.com",
      address: { streetAddress: "Koekatu 2", postalCode: "00990", city: "Esimerkkilä", country: "FI" },
    })
    expect(request.parties.receiver).toMatchObject({
      customerNumber: "1234567",
      name: "Testikauppa Oy",
      reference: "1001",
      address: { streetAddress: "Varastotie 5", postalCode: "00980" },
    })
    expect(mocks.locking.execute).toHaveBeenCalledWith("matkahuolto-return:ful_1", expect.any(Function), expect.any(Object))
  })

  it("saves the booking and activation code and stores the label privately", async () => {
    const { deps: d, mocks, stored } = deps(returnRecord())

    await bookReturn("ret_1", d)

    expect(mocks.files.createFiles).toHaveBeenCalledWith(expect.objectContaining({ access: "private", content: "JVBERi0xLjQK" }))
    expect(stored.get("ful_1")).toEqual({
      matkahuolto_return: { status: "booked", error: null },
      matkahuolto: {
        shipment_number: "MH000000001FI",
        parcel_numbers: ["MH000000001FI"],
        activation_code: "7654321",
        label_file_id: "file_1",
      },
      matkahuolto_label_pdf: null,
    })
  })

  it("announces the booked return with its activation code", async () => {
    const { deps: d, mocks } = deps(returnRecord())

    await bookReturn("ret_1", d)

    expect(mocks.events.emit).toHaveBeenCalledWith({
      name: RETURN_BOOKED_EVENT,
      data: {
        order_id: "order_1",
        return_id: "ret_1",
        fulfillment_id: "ful_1",
        shipment_number: "MH000000001FI",
        activation_code: "7654321",
      },
    })
    expect(RETURN_BOOKED_EVENT).toBe("matkahuolto.return_booked")
  })

  it("books a return that failed before, as Book again does", async () => {
    const { deps: d, mocks } = deps(returnRecord({}, { data: { matkahuolto_return: { status: "failed", error: "x" } } }))

    await expect(bookReturn("ret_1", d)).resolves.toEqual([{ fulfillment_id: "ful_1", status: "booked" }])
    expect(mocks.shipments.book).toHaveBeenCalledTimes(1)
  })

  it("clears the reason of an earlier failure once the parcel is booked", async () => {
    const { deps: d, stored } = deps(returnRecord({}, { data: { matkahuolto_return: { status: "failed", error: "x" } } }))

    await bookReturn("ret_1", d)

    expect(stored.get("ful_1")?.matkahuolto_return).toEqual({ status: "booked", error: null })
  })

  it.each([
    ["already booked", { data: { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH1" } } }],
    ["cancelled", { canceled_at: "2026-12-15T10:00:00Z" }],
    ["recorded without booking", { data: { booked_with_matkahuolto: false } }],
  ])("leaves a %s fulfillment alone", async (_name, fulfillment) => {
    const { deps: d, mocks } = deps(returnRecord({}, fulfillment))

    await expect(bookReturn("ret_1", d)).resolves.toEqual([])
    expect(mocks.shipments.book).not.toHaveBeenCalled()
  })

  it("books only once when the parcel was booked while waiting for the lock", async () => {
    const { deps: d, mocks, stored } = deps(returnRecord())
    // Someone else books it first: the job finds it booked when it re-reads.
    mocks.locking.execute.mockImplementation(async (_key: string, job: () => Promise<unknown>) => {
      stored.set("ful_1", { matkahuolto_return: { status: "booked" }, matkahuolto: { shipment_number: "MH1" } })
      return job()
    })

    await expect(bookReturn("ret_1", d)).resolves.toEqual([])
    expect(mocks.shipments.book).not.toHaveBeenCalled()
  })

  it.each([["claim_id", "claim_1"], ["exchange_id", "exch_1"]])(
    "marks the return of a claim or exchange (%s) as not supported, without booking",
    async (key, value) => {
      const { deps: d, mocks, stored } = deps(returnRecord({ [key]: value }))

      await expect(bookReturn("ret_1", d)).resolves.toEqual([{ fulfillment_id: "ful_1", status: "not_supported" }])
      expect(mocks.shipments.book).not.toHaveBeenCalled()
      expect(stored.get("ful_1")).toMatchObject({ matkahuolto_return: { status: "not_supported" } })
    }
  )

  it("saves why the booking failed, without throwing", async () => {
    const { deps: d, stored, mocks } = deps(returnRecord(), {
      shipments: { book: jest.fn().mockRejectedValue(new Error("Matkahuolto refused the shipment: too heavy")) },
    } as Partial<ReturnBookingDeps>)

    await expect(bookReturn("ret_1", d)).resolves.toEqual([
      { fulfillment_id: "ful_1", status: "failed", error: "Matkahuolto refused the shipment: too heavy" },
    ])
    expect(stored.get("ful_1")).toEqual({
      matkahuolto_return: { status: "failed", error: "Matkahuolto refused the shipment: too heavy" },
    })
    expect(mocks.events.emit).not.toHaveBeenCalled()
  })

  it("fails a return whose products have no weight, naming them", async () => {
    const record = returnRecord()
    record.order.items[0].variant = { weight: null } as any
    const { deps: d, mocks } = deps(record)

    const [result] = (await bookReturn("ret_1", d)) ?? []

    expect(result).toMatchObject({ status: "failed", error: expect.stringContaining("Testipaita") })
    expect(mocks.shipments.book).not.toHaveBeenCalled()
  })

  it("fails a return whose order has no shipping address", async () => {
    const record = returnRecord()
    record.order.shipping_address = null as any
    const { deps: d, mocks } = deps(record)

    const [result] = (await bookReturn("ret_1", d)) ?? []

    expect(result).toMatchObject({ status: "failed", error: expect.stringContaining("address") })
    expect(mocks.shipments.book).not.toHaveBeenCalled()
  })

  it("sends the parcel to the shop's address when the stock location has no street address", async () => {
    const { deps: d, mocks } = deps(returnRecord({}, { delivery_address: { address_1: null, city: null } }))

    await bookReturn("ret_1", d)

    expect(mocks.shipments.book.mock.calls[0][0].shipments[0].parties.receiver.address).toEqual({
      streetAddress: "Testikatu 1",
      postalCode: "00990",
      city: "Esimerkkilä",
      country: "FI",
    })
  })

  it("does nothing without the booking options", async () => {
    const { deps: d, mocks } = deps(returnRecord(), { options: { ...options, booking: undefined } })

    await expect(bookReturn("ret_1", d)).resolves.toEqual([])
    expect(mocks.query.graph).not.toHaveBeenCalled()
  })

  it("answers null for a return that is unknown or has no Matkahuolto fulfillment", async () => {
    await expect(bookReturn("ret_x", deps(undefined).deps)).resolves.toBeNull()
    await expect(
      bookReturn("ret_1", deps(returnRecord({}, { provider_id: "manual_manual" })).deps)
    ).resolves.toBeNull()
    await expect(bookReturn("ret_1", deps(returnRecord({ fulfillments: [] })).deps)).resolves.toBeNull()
  })
})
