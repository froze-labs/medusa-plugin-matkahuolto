import { buildSearchRequest, parseSearchResponse } from "../xml"

// Invented pickup points: names, addresses and ids are not real.
const replyXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<MHSearchOfficesReply>
  <Office>
    <SeqNumber>1</SeqNumber>
    <Id>9001</Id>
    <Type>MHN</Type>
    <Name>TESTIKAUPPA ESIMERKKILÄ</Name>
    <StreetAddress>KOEKATU 1</StreetAddress>
    <PostalCode>00990</PostalCode>
    <City>ESIMERKKILÄ</City>
    <Country>FI</Country>
    <ShopId>X100</ShopId>
    <Distance>0</Distance>
    <Latitude>60,123456</Latitude>
    <Longitude>24,654321</Longitude>
  </Office>
  <Office>
    <SeqNumber>2</SeqNumber>
    <Id>9002</Id>
    <Type>MHE</Type>
    <Name>PAKETTIAUTOMAATTI KOEKUJA</Name>
    <StreetAddress>KOEKUJA 2 B</StreetAddress>
    <PostalCode>00991</PostalCode>
    <City>ESIMERKKILÄ</City>
    <Country>FI</Country>
    <Distance>1,5</Distance>
  </Office>
</MHSearchOfficesReply>`

describe("buildSearchRequest", () => {
  it("builds an address search with the customer number, filter, limit and coordinates", () => {
    const xml = buildSearchRequest("1234567", {
      postalCode: "00990",
      streetAddress: "Koekatu 1",
      city: "Esimerkkilä",
      countryCode: "FI",
      filter: "lockers",
      limit: 3,
    })

    expect(xml).toMatch(/^<\?xml version="1\.0" encoding="ISO-8859-1"\?>/)
    expect(xml).toContain("<Login>1234567</Login>")
    expect(xml).toContain("<PostalCode>00990</PostalCode>")
    expect(xml).toContain("<StreetAddress>Koekatu 1</StreetAddress>")
    expect(xml).toContain("<City>Esimerkkilä</City>")
    expect(xml).toContain("<Country>FI</Country>")
    expect(xml).toContain("<OfficeType>A</OfficeType>")
    expect(xml).toContain("<MaxResults>3</MaxResults>")
    expect(xml).toContain("<Coordinates>Y</Coordinates>")
    expect(xml).toContain("<ResponseType>XML</ResponseType>")
  })

  it.each([
    ["all", ""],
    ["no_lockers", "N"],
    ["no_outdoor_lockers", "U"],
  ] as const)("maps the %s filter to office type %j", (filter, code) => {
    expect(buildSearchRequest("1", { postalCode: "00990", filter })).toContain(
      `<OfficeType>${code}</OfficeType>`
    )
  })

  it("builds a lookup by pickup point id", () => {
    const xml = buildSearchRequest("1234567", { id: "9001" })
    expect(xml).toContain("<Id>9001</Id>")
    expect(xml).not.toContain("<PostalCode>")
  })

  it("escapes XML special characters in user input", () => {
    const xml = buildSearchRequest("1", { postalCode: "00990", streetAddress: `A & B <"x">` })
    expect(xml).toContain("<StreetAddress>A &amp; B &lt;&quot;x&quot;&gt;</StreetAddress>")
  })
})

describe("parseSearchResponse", () => {
  it("parses pickup points with addresses, types, coordinates and distances", () => {
    expect(parseSearchResponse(replyXml)).toEqual({
      points: [
        {
          id: "9001",
          name: "TESTIKAUPPA ESIMERKKILÄ",
          type: "parcel_point",
          address: { street: "KOEKATU 1", postal_code: "00990", city: "ESIMERKKILÄ", country_code: "FI" },
          coordinates: { latitude: 60.123456, longitude: 24.654321 },
          distance_km: 0,
        },
        {
          id: "9002",
          name: "PAKETTIAUTOMAATTI KOEKUJA",
          type: "parcel_locker",
          address: { street: "KOEKUJA 2 B", postal_code: "00991", city: "ESIMERKKILÄ", country_code: "FI" },
          coordinates: null,
          distance_km: 1.5,
        },
      ],
    })
  })

  it.each([
    ["MHA", "terminal"],
    ["MHT", "terminal"],
    ["MHM", "parcel_point"],
    ["MHX", "abroad"],
    ["ZZZ", "other"],
  ])("maps office type %s to %s", (code, type) => {
    const xml = `<MHSearchOfficesReply><Office><Id>1</Id><Type>${code}</Type><Name>N</Name></Office></MHSearchOfficesReply>`
    const result = parseSearchResponse(xml)
    expect("points" in result && result.points[0].type).toBe(type)
  })

  it("keeps leading zeros in ids and postal codes", () => {
    const xml = `<MHSearchOfficesReply><Office><Id>0042</Id><Type>MHN</Type><Name>N</Name><PostalCode>00100</PostalCode></Office></MHSearchOfficesReply>`
    const result = parseSearchResponse(xml)
    expect("points" in result && result.points[0]).toMatchObject({
      id: "0042",
      address: { postal_code: "00100" },
    })
  })

  it("returns an empty list for a reply without offices", () => {
    expect(parseSearchResponse("<MHSearchOfficesReply></MHSearchOfficesReply>")).toEqual({ points: [] })
  })

  it("returns the error number of an error reply", () => {
    const xml = `<MHSearchOfficesReply><ErrorNbr>1004</ErrorNbr><ErrorMsg>Ei toimipisteitä</ErrorMsg></MHSearchOfficesReply>`
    expect(parseSearchResponse(xml)).toEqual({ errorCode: 1004 })
  })

  it("throws on a reply that is not a pickup point reply", () => {
    expect(() => parseSearchResponse("<html>Bad gateway</html>")).toThrow()
  })
})
