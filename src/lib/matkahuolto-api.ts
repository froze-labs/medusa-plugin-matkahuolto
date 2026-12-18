import type { MatkahuoltoOptions } from "./options"

const BASE_URLS: Record<MatkahuoltoOptions["environment"], string> = {
  test: "https://api-test.matkahuolto.fi/api/e-public-api/v5",
  production: "https://api.matkahuolto.fi/api/e-public-api/v5",
}

/** The v5 API's base URL for the plugin's `environment` option. */
export function matkahuoltoBaseUrl(environment: MatkahuoltoOptions["environment"]): string {
  return BASE_URLS[environment]
}

// Ask for a new token this long before the old one expires.
const TOKEN_MARGIN_MS = 60 * 1000

/**
 * A request to Matkahuolto could not be completed: the network failed, it timed out, or
 * Matkahuolto refused the client ID and secret. Messages never include credentials or tokens.
 */
export class MatkahuoltoRequestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MatkahuoltoRequestError"
  }
}

export type ApiResponse = { status: number; body: string }

export type QueryParams = Record<string, string | number | boolean | string[] | undefined>

export type MatkahuoltoApiClientOptions = Pick<
  MatkahuoltoOptions,
  "clientId" | "clientSecret" | "environment"
> & {
  fetch?: typeof fetch
  timeoutMs?: number
  now?: () => number
}

/**
 * Client for Matkahuolto's v5 API. Exchanges the client ID and secret for an access token, keeps
 * it until shortly before it expires, and sends it as a Bearer token.
 */
export class MatkahuoltoApiClient {
  private readonly baseUrl: string
  private readonly clientId: string
  private readonly clientSecret: string
  private readonly fetch: typeof fetch
  private readonly timeoutMs: number
  private readonly now: () => number
  private token?: { value: string; expires: number }
  private pendingToken?: Promise<string>

  constructor(options: MatkahuoltoApiClientOptions) {
    this.baseUrl = matkahuoltoBaseUrl(options.environment)
    this.clientId = options.clientId
    this.clientSecret = options.clientSecret
    this.fetch = options.fetch ?? globalThis.fetch
    this.timeoutMs = options.timeoutMs ?? 10_000
    this.now = options.now ?? Date.now
  }

  /** Sends a GET request. See {@link request}. */
  async get(path: string, query: QueryParams = {}): Promise<ApiResponse> {
    return this.request("GET", path, { query })
  }

  /** Sends a POST request with a JSON body. See {@link request}. */
  async post(path: string, body: unknown, options: { timeoutMs?: number } = {}): Promise<ApiResponse> {
    return this.request("POST", path, { body, timeoutMs: options.timeoutMs })
  }

  /** Sends a DELETE request. See {@link request}. */
  async delete(path: string): Promise<ApiResponse> {
    return this.request("DELETE", path)
  }

  /**
   * Sends a request and returns the status and body, whatever the status. If Matkahuolto rejects
   * the token, gets a new one and tries once more: a rejected token means the request was not
   * handled, so this is safe for POST and DELETE too.
   */
  private async request(
    method: string,
    path: string,
    { query = {}, body, timeoutMs }: { query?: QueryParams; body?: unknown; timeoutMs?: number } = {}
  ): Promise<ApiResponse> {
    const url = this.url(path, query)
    const json = body === undefined ? undefined : JSON.stringify(body)
    const send = (token: string) =>
      this.send(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(json === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: json,
        timeoutMs,
      })

    let token = await this.accessToken()
    let response = await send(token)
    if (response.status === 401) {
      this.forget(token)
      token = await this.accessToken()
      response = await send(token)
    }
    return response
  }

  private url(path: string, query: QueryParams): string {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries(query)) {
      if (value === undefined) continue
      for (const item of Array.isArray(value) ? value : [value]) {
        params.append(name, String(item))
      }
    }
    const search = params.toString()
    return `${this.baseUrl}${path}${search ? `?${search}` : ""}`
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expires > this.now()) {
      return this.token.value
    }
    // Requests that start together share one token request.
    this.pendingToken ??= this.requestToken().finally(() => {
      this.pendingToken = undefined
    })
    return this.pendingToken
  }

  private forget(token: string): void {
    if (this.token?.value === token) {
      this.token = undefined
    }
  }

  private async requestToken(): Promise<string> {
    const response = await this.send(`${this.baseUrl}/auth/token`, {
      method: "POST",
      headers: { client_id: this.clientId, client_secret: this.clientSecret },
    })

    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new MatkahuoltoRequestError(
        `Matkahuolto refused the client ID and secret (HTTP ${response.status}): check the ` +
          "plugin's clientId, clientSecret and environment options"
      )
    }
    if (response.status !== 200) {
      throw new MatkahuoltoRequestError(`Matkahuolto token request failed (HTTP ${response.status})`)
    }

    let reply: { access_token?: unknown; expires_in?: unknown }
    try {
      reply = JSON.parse(response.body)
    } catch {
      reply = {}
    }
    if (typeof reply.access_token !== "string" || reply.access_token === "") {
      // Don't include the body: it may hold a token.
      throw new MatkahuoltoRequestError("Matkahuolto token reply had no access token")
    }

    const lifetimeMs = typeof reply.expires_in === "number" ? reply.expires_in * 1000 : 0
    this.token = {
      value: reply.access_token,
      expires: this.now() + Math.max(0, lifetimeMs - TOKEN_MARGIN_MS),
    }
    return reply.access_token
  }

  private async send(
    url: string,
    {
      method,
      headers,
      body,
      timeoutMs = this.timeoutMs,
    }: { method: string; headers: Record<string, string>; body?: string; timeoutMs?: number }
  ): Promise<ApiResponse> {
    try {
      const response = await this.fetch(url, {
        method,
        headers: { Accept: "application/json", ...headers },
        body,
        signal: AbortSignal.timeout(timeoutMs),
      })
      return { status: response.status, body: await response.text() }
    } catch (error) {
      // Fetch errors describe the failure, not the request headers.
      const reason = error instanceof Error ? error.message : String(error)
      throw new MatkahuoltoRequestError(`Matkahuolto request failed: ${reason}`)
    }
  }
}

const shared = new Map<string, MatkahuoltoApiClient>()

/**
 * One client per set of credentials, so the provider and the API routes share an access token.
 */
export function getMatkahuoltoApi(
  options: Pick<MatkahuoltoOptions, "clientId" | "clientSecret" | "environment">
): MatkahuoltoApiClient {
  const key = JSON.stringify([options.environment, options.clientId, options.clientSecret])
  let client = shared.get(key)
  if (!client) {
    client = new MatkahuoltoApiClient(options)
    shared.set(key, client)
  }
  return client
}
