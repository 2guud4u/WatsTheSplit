import type { ErrorCode } from "../../shared/wire.ts"

// Vite base (root "/" in prod) bakes into import.meta.env.BASE_URL; strip its
// trailing slash for path joins. Kept so a subpath deploy still works by build arg.
export const BASE = (import.meta.env?.BASE_URL ?? "/").replace(/\/$/, "")

// ---------- errors ----------

export class ApiError<C extends string = ErrorCode> extends Error {
  readonly status: number // 0 = network failure
  readonly code: C
  readonly data: Record<string, unknown> // extra server fields, e.g. { protected: true }
  constructor(status: number, code: C, data: Record<string, unknown> = {}) {
    super(code)
    this.status = status
    this.code = code
    this.data = data
  }
}

export function isApiError<P extends string>(e: unknown, ...codes: P[]): e is ApiError<P> {
  return e instanceof ApiError && (codes.length === 0 || codes.includes(e.code as P))
}

// Human copy for error codes — one catalog instead of per-site mapping.
const COPY: Partial<Record<ErrorCode | "network" | "bad_response", string>> = {
  bad_email: "That doesn't look like an email address",
  too_many_codes: "Too many codes sent — wait a bit and try again",
  send_failed: "Couldn't send the email — try again later",
  no_code: "Send a code first",
  code_expired: "Code expired — send a new one",
  too_many_attempts: "Too many tries — send a new code",
  wrong_code: "Wrong code — check the email",
  password_required: "This trip is locked — enter its password",
  password_empty: "Trips must keep a password",
  wrong_password: "Wrong password — try again",
  too_many_passwords: "Too many tries — wait a bit before trying again",
  end_date_required: "Set an end date first — Wrapped and payment nudges wait for the trip to end",
  bad_nudge: "Nudges can be off, or 3 or 7 days after the end",
  no_access: "You don't have access to this journey",
  name_taken: "Name taken — pick another",
  member_linked: "That member is linked to another account",
  member_in_use: "That member is used by expenses or settlements",
  cannot_remove_self: "You can't remove yourself",
  name_mismatch: "The name doesn't match — type it exactly to confirm",
  currencies_locked: "Currencies are set at creation only",
  no_trip_access: "You don't have access to this trip",
  name_required: "Give it a name first",
  bad_name: "That name won't work. Try another",
  bad_split_type: "Pick a way to split",
  empty: "That file is empty",
  only_creator: "Only the owner can change that",
  bad_currency: "Unknown currency",
  bad_total: "Enter a valid total",
  bad_payer: "Pick someone in this trip",
  bad_members: "Pick two different members of this trip",
  bad_amount: "Enter a positive amount",
  member_or_name_required: "Pick a member or type a new name",
  need_two_members: "Pick at least two members to merge",
  no_trips: "Pick at least one trip",
  settle_currency_mismatch: "All trips must settle in the same currency",
  already_in_journey: "That trip is already in a journey",
  not_image: "That file isn't an image",
  too_large: "Photo is over 10 MB",
  payer_only: "Only the payer can mark this paid",
  payer_or_self_only: "Only the payer or that person can change this",
  not_your_member: "You can only change your own member",
  not_signed_in: "Sign in first — how to pay you is tied to your account",
  network: "Can't reach the server — check your connection",
  bad_response: "Unexpected server response",
  trip_not_found: "Trip not found",
  expense_not_found: "Expense not found",
  journey_not_found: "Journey not found",
  member_not_found: "Member not found",
  item_not_found: "That item is already gone",
  photo_not_found: "That photo is already gone",
  settlement_not_found: "That payment is already gone",
}

export function describeError(e: unknown, overrides: Partial<Record<ErrorCode, string>> = {}): string {
  if (e instanceof ApiError) {
    const o = overrides[e.code as ErrorCode]
    if (o) {
      return o
    }
    const c = COPY[e.code as ErrorCode]
    if (c) {
      return c
    }
    return `${e.code} (${e.status})`
  }
  return e instanceof Error ? e.message : "Something went wrong"
}

// ---------- transport ----------

export type Transport = {
  send(req: { method: string; path: string; json?: unknown; file?: Blob }): Promise<{ status: number; data: unknown }>
  subscribe(tripToken: string, on: (ev: "message" | "reopen") => void): () => void
  url(path: string): string
}

export const browserTransport = (base: string): Transport => ({
  send: async ({ method, path, json, file }) => {
    try {
      const headers: Record<string, string> = { "x-wts": "1" }
      if (file !== undefined) {
        headers["content-type"] = file.type
      } else if (json !== undefined) {
        headers["content-type"] = "application/json"
      }
      const res = await fetch(base + path, {
        method,
        headers,
        body: file ?? (json !== undefined ? JSON.stringify(json) : undefined),
        credentials: "same-origin",
      })
      const data: unknown = await res.json().catch(() => ({}))
      return { status: res.status, data }
    } catch {
      return { status: 0, data: {} }
    }
  },
  subscribe: (tripToken, on) => {
    const es = new EventSource(base + `/api/trips/${tripToken}/events`)
    es.onmessage = () => on("message")
    // reopen = a stream that failed and reconnected; pings may have been
    // missed, so watchers treat it as a change. The initial open isn't a reopen.
    let seenError = false
    es.onerror = () => {
      seenError = true
    }
    es.onopen = () => {
      if (seenError) {
        on("reopen")
      }
    }
    return () => es.close()
  },
  url: (path) => base + path,
})
