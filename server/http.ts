import type { ErrorCode } from "../shared/wire.ts"

/** The one JSON response builder; `err` is the one failure shape (see AGENTS.md). */
export const json = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  })
export const err = (status: number, error: ErrorCode, extra: Record<string, unknown> = {}) =>
  json({ error, ...extra }, { status })
