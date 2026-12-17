import { returnParcel } from "../return-status"

describe("returnParcel", () => {
  it("describes a booked return parcel", () => {
    expect(
      returnParcel({
        id: "ful_1",
        data: {
          matkahuolto_return: { status: "booked" },
          matkahuolto: { shipment_number: "MH1", activation_code: "7654321", label_file_id: "file_1" },
        },
      })
    ).toEqual({ fulfillment_id: "ful_1", status: "booked", shipment_number: "MH1", activation_code: "7654321", has_label: true })
  })

  it("keeps the reason a booking failed", () => {
    expect(returnParcel({ id: "ful_1", data: { matkahuolto_return: { status: "failed", error: "too heavy" } } })).toEqual({
      fulfillment_id: "ful_1",
      status: "failed",
      error: "too heavy",
      has_label: false,
    })
  })

  it("reads a return recorded without booking as not booked", () => {
    expect(returnParcel({ id: "ful_1", data: { booked_with_matkahuolto: false } })).toEqual({
      fulfillment_id: "ful_1",
      status: "not_booked",
      has_label: false,
    })
  })

  it("reads anything else as not a return parcel", () => {
    expect(returnParcel({ id: "ful_1", data: { pickup_point_id: "8149" } })).toBeNull()
  })
})
