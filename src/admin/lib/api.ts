// Set by Medusa's admin build: where the Medusa server is.
declare const __BACKEND_URL__: string | undefined

/** A request to the Medusa admin API with the signed-in user's session. Throws Medusa's message. */
export async function adminFetch<T = Record<string, unknown>>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const backend = typeof __BACKEND_URL__ === "string" ? __BACKEND_URL__.replace(/\/$/, "") : ""
  const response = await fetch(`${backend}${path}`, {
    method: init.method ?? "GET",
    credentials: "include",
    headers: init.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof body.message === "string" ? body.message : `Request failed (${response.status})`)
  }
  return body as T
}
