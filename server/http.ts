import type { ErrorCode } from "../shared/wire.ts"

/** The one JSON response builder; `err` is the one failure shape (see AGENTS.md). */
export const json = (data: unknown, init: ResponseInit = {}) => {
  const headers = new Headers(init.headers)
  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json")
  }
  return new Response(JSON.stringify(data), { ...init, headers })
}
export const err = (status: number, error: ErrorCode, extra: Record<string, unknown> = {}) =>
  json({ error, ...extra }, { status })
