import { MatkahuoltoApiClient, MatkahuoltoRequestError, getMatkahuoltoApi } from "../matkahuolto-api"

const credentials = {
  clientId: "fake-client-id",
  clientSecret: "fake-client-secret",
  environment: "test" as const,
}

const tokenReply = (token: string, expiresIn = 86400) =>
  new Response(JSON.stringify({ access_token: token, expires_in: expiresIn, token_type: "Bearer" }), {
    status: 200,
  })

type Call = { url: string; init?: RequestInit }

/** A fetch that answers token requests and API requests from separate queues. */
function fakeFetch(tokens: (() => Response)[], replies: (() => Response)[]) {
  const calls: Call[] = []
  const fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    const next = String(url).endsWith("/auth/token") ? tokens.shift() : replies.shift()
    if (!next) throw new Error(`unexpected request to ${String(url)}`)
    return next()
  })
  return { fetch, calls, apiCalls: () => calls.filter((c) => !c.url.endsWith("/auth/token")) }
}

function header(call: Call, name: string): string | undefined {
  return (call.init?.headers as Record<string, string> | undefined)?.[name]
}

describe("MatkahuoltoApiClient", () => {
  it("gets a token with the client ID and secret, then sends it as a Bearer token", async () => {
    const { fetch, calls } = fakeFetch([() => tokenReply("token-1")], [() => new Response("[]")])
    const api = new MatkahuoltoApiClient({ ...credentials, fetch })

    const response = await api.get("/nearby-pickup-points", { postalCode: "00990" })

    expect(response).toEqual({ status: 200, body: "[]" })
    expect(calls[0].url).toBe("https://api-test.matkahuolto.fi/api/e-public-api/v5/auth/token")
    expect(calls[0].init?.method).toBe("POST")
    expect(header(calls[0], "client_id")).toBe("fake-client-id")
    expect(header(calls[0], "client_secret")).toBe("fake-client-secret")
    expect(calls[1].url).toBe(
      "https://api-test.matkahuolto.fi/api/e-public-api/v5/nearby-pickup-points?postalCode=00990"
    )
    expect(header(calls[1], "Authorization")).toBe("Bearer token-1")
    expect(header(calls[1], "client_secret")).toBeUndefined()
  })

  it("uses the production server in production", async () => {
    const { fetch, calls } = fakeFetch([() => tokenReply("t")], [() => new Response("[]")])
    await new MatkahuoltoApiClient({ ...credentials, environment: "production", fetch }).get("/x")
    expect(calls.every((c) => c.url.startsWith("https://api.matkahuolto.fi/api/e-public-api/v5/"))).toBe(
      true
    )
  })

  it("repeats array parameters and leaves out undefined ones", async () => {
    const { fetch, apiCalls } = fakeFetch([() => tokenReply("t")], [() => new Response("[]")])
    await new MatkahuoltoApiClient({ ...credentials, fetch }).get("/nearby-pickup-points", {
      city: "Esimerkkilä",
      officeType: undefined,
      additionalFeatures: ["outdoors-excluded", "accessibility"],
    })
    expect(apiCalls()[0].url).toMatch(
      /\?city=Esimerkkil%C3%A4&additionalFeatures=outdoors-excluded&additionalFeatures=accessibility$/
    )
  })

  it("reuses the token until shortly before it expires", async () => {
    let now = 1_000_000
    const { fetch, calls } = fakeFetch(
      [() => tokenReply("token-1", 3600), () => tokenReply("token-2", 3600)],
      [() => new Response("[]"), () => new Response("[]"), () => new Response("[]")]
    )
    const api = new MatkahuoltoApiClient({ ...credentials, fetch, now: () => now })

    await api.get("/a")
    now += 3500 * 1000 // more than a minute left
    await api.get("/b")
    now += 60 * 1000 // less than a minute left
    await api.get("/c")

    const sent = calls.filter((c) => !c.url.endsWith("/auth/token")).map((c) => header(c, "Authorization"))
    expect(sent).toEqual(["Bearer token-1", "Bearer token-1", "Bearer token-2"])
  })

  it("asks for one token when requests start at the same time", async () => {
    const { fetch } = fakeFetch(
      [() => tokenReply("t")],
      [() => new Response("[]"), () => new Response("[]")]
    )
    const api = new MatkahuoltoApiClient({ ...credentials, fetch })

    await Promise.all([api.get("/a"), api.get("/b")])

    expect(fetch.mock.calls.filter(([url]) => String(url).endsWith("/auth/token"))).toHaveLength(1)
  })

  it("gets a new token and retries once when Matkahuolto rejects the token", async () => {
    const { fetch, apiCalls } = fakeFetch(
      [() => tokenReply("old"), () => tokenReply("new")],
      [() => new Response("", { status: 401 }), () => new Response("[]")]
    )

    const response = await new MatkahuoltoApiClient({ ...credentials, fetch }).get("/a")

    expect(response.status).toBe(200)
    expect(apiCalls().map((c) => header(c, "Authorization"))).toEqual(["Bearer old", "Bearer new"])
  })

  it("returns the second 401 instead of retrying forever", async () => {
    const { fetch } = fakeFetch(
      [() => tokenReply("a"), () => tokenReply("b")],
      [() => new Response("", { status: 401 }), () => new Response("", { status: 401 })]
    )
    await expect(new MatkahuoltoApiClient({ ...credentials, fetch }).get("/a")).resolves.toMatchObject({
      status: 401,
    })
  })

  it("explains a refused client ID or secret without revealing them", async () => {
    const { fetch } = fakeFetch(
      [() => new Response('{"error":"invalid_client"}', { status: 401 })],
      []
    )
    const error = await new MatkahuoltoApiClient({ ...credentials, fetch }).get("/a").catch((e) => e)

    expect(error).toBeInstanceOf(MatkahuoltoRequestError)
    expect(error.message).toMatch(/refused the client ID and secret \(HTTP 401\)/)
    expect(error.message).toMatch(/clientId, clientSecret and environment/)
    expect(error.message).not.toContain("fake-client")
  })

  it("rejects a token reply without a token", async () => {
    const { fetch } = fakeFetch([() => new Response('{"token_type":"Bearer"}')], [])
    await expect(new MatkahuoltoApiClient({ ...credentials, fetch }).get("/a")).rejects.toThrow(
      MatkahuoltoRequestError
    )
  })

  it("turns network failures and timeouts into request errors", async () => {
    const fetch = jest.fn(async () => {
      throw new DOMException("The operation was aborted due to timeout", "TimeoutError")
    })
    const error = await new MatkahuoltoApiClient({ ...credentials, fetch }).get("/a").catch((e) => e)
    expect(error).toBeInstanceOf(MatkahuoltoRequestError)
    expect(error.message).toContain("timeout")
  })
})

describe("MatkahuoltoApiClient.post and delete", () => {
  it("sends a JSON body with the Bearer token", async () => {
    const { fetch, apiCalls } = fakeFetch([() => tokenReply("t")], [() => new Response("{}", { status: 201 })])

    const response = await new MatkahuoltoApiClient({ ...credentials, fetch }).post("/shipments", {
      shipments: [{ productCode: "80" }],
    })

    expect(response.status).toBe(201)
    const [call] = apiCalls()
    expect(call.url).toBe("https://api-test.matkahuolto.fi/api/e-public-api/v5/shipments")
    expect(call.init?.method).toBe("POST")
    expect(header(call, "Content-Type")).toBe("application/json")
    expect(header(call, "Authorization")).toBe("Bearer t")
    expect(JSON.parse(String(call.init?.body))).toEqual({ shipments: [{ productCode: "80" }] })
  })

  it("retries a POST once with a new token when the token is rejected", async () => {
    const { fetch, apiCalls } = fakeFetch(
      [() => tokenReply("old"), () => tokenReply("new")],
      [() => new Response("", { status: 401 }), () => new Response("{}", { status: 201 })]
    )
    await new MatkahuoltoApiClient({ ...credentials, fetch }).post("/shipments", {})
    expect(apiCalls().map((c) => [header(c, "Authorization"), c.init?.body])).toEqual([
      ["Bearer old", "{}"],
      ["Bearer new", "{}"],
    ])
  })

  it("sends a DELETE without a body", async () => {
    const { fetch, apiCalls } = fakeFetch([() => tokenReply("t")], [() => new Response(null, { status: 204 })])

    const response = await new MatkahuoltoApiClient({ ...credentials, fetch }).delete("/shipments/MH1")

    expect(response).toEqual({ status: 204, body: "" })
    expect(apiCalls()[0].init?.method).toBe("DELETE")
    expect(apiCalls()[0].init?.body).toBeUndefined()
  })
})

describe("getMatkahuoltoApi", () => {
  it("shares one client, and so one token, per set of credentials", () => {
    expect(getMatkahuoltoApi(credentials)).toBe(getMatkahuoltoApi({ ...credentials }))
    expect(getMatkahuoltoApi(credentials)).not.toBe(
      getMatkahuoltoApi({ ...credentials, environment: "production" })
    )
  })
})
