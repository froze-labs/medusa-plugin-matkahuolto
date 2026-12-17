// Set by Medusa's admin build: where the Medusa server is.
declare const __BACKEND_URL__: string | undefined

type RequestInit = { method?: string; body?: unknown }

async function request(path: string, init: RequestInit): Promise<Response> {
  const backend = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__.replace(/\/$/, "") : ""
  const response = await fetch(`${backend}${path}`, {
    method: init.method ?? "GET",
    credentials: "include",
    headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    throw new Error(typeof body.message === "string" ? body.message : `Request failed (${response.status})`)
  }
  return response
}

/** A request to the Medusa admin API with the signed-in user's session. Throws Medusa's message. */
export async function adminFetch<T = Record<string, unknown>>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init)
  return (await response.json().catch(() => ({}))) as T
}

/** {@link adminFetch} for a file, such as a PDF. */
export async function adminFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const response = await request(path, init)
  return response.blob()
}
