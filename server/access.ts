import type { ErrorCode } from "../shared/wire.ts"
import { db, stmt } from "./db.ts"
import { journeyTrips } from "./ledger.ts"
import type { Journey, Member, Session, Trip } from "./types.ts"

// ---------- sessions ----------
// handle() resolves the session once and passes it to the route — handlers
// receive `s` directly; the WeakMap ordering trick is gone.
const COOKIE = "wts_session"
const now = () => new Date().toISOString()

// 90 days is long enough for a per-device cookie to survive a trip, short
// enough that a leaked token is not immortal. The cookie Max-Age and the
// row's expires_at use the same window so the browser and the server agree.
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000
const SESSION_MAX_AGE_S = Math.floor(SESSION_TTL_MS / 1000)
const expiry = () => new Date(Date.now() + SESSION_TTL_MS).toISOString()

// expires_at is compared in WHERE only — the returned session stays the
// shape handlers expect (token, user_sub).
const qSession = {
  get: (t: string) =>
    stmt<Session, [string, string]>("SELECT token, user_sub FROM sessions WHERE token = ? AND expires_at > ?").get(
      t,
      now()
    ),
}
const qTrip = { get: (t: string) => stmt<Trip, [string]>("SELECT * FROM trips WHERE token = ?").get(t) }
const qJourney = { get: (t: string) => stmt<Journey, [string]>("SELECT * FROM journeys WHERE token = ?").get(t) }
const qMember = { get: (id: string) => stmt<Member, [string]>("SELECT * FROM members WHERE id = ?").get(id) }

// Cookie builder shared by ensureSession and the sign-in rotation so the
// flags live in exactly one place. `secure` is decided from BASE_URL at boot:
// over plain http (localhost dev) the Secure flag would drop the cookie.
let COOKIE_SECURE = false
export function setCookieSecure(secure: boolean): void {
  COOKIE_SECURE = secure
}
export const sessionCookie = (token: string): string =>
  `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_S}${COOKIE_SECURE ? "; Secure" : ""}`

/** Cookie session → session row, or a fresh anonymous session (+ cookie headers). */
export function ensureSession(req: Request): { session: Session; headers: HeadersInit } {
  const m = /(?:^|;\s*)wts_session=([^;]+)/.exec(req.headers.get("cookie") ?? "")
  if (m) {
    const s = qSession.get(decodeURIComponent(m[1] ?? ""))
    if (s) {
      return { session: s, headers: {} }
    }
  }
  // Opportunistic reap: expired rows are inert (qSession filters them out),
  // but leaving them behind grows the table forever.
  db.run("DELETE FROM sessions WHERE expires_at <= ?", [now()])
  const token = crypto.randomUUID()
  db.run("INSERT INTO sessions (token, user_sub, created_at, expires_at) VALUES (?, NULL, ?, ?)", [
    token,
    now(),
    expiry(),
  ])
  return {
    session: { token, user_sub: null },
    headers: { "set-cookie": sessionCookie(token) },
  }
}

/**
 * Mint a new session token and move every session-keyed row (claims, consents,
 * journey grants, trip-creator markers) onto it. Call at privilege change —
 * anonymous → signed-in — so a token an attacker could have planted before
 * sign-in never becomes an authenticated session (session fixation, OWASP
 * A07). Returns the new token; the caller sets the cookie on the response.
 */
export function rotateSession(old: Session, userSub: string | null): string {
  const token = crypto.randomUUID()
  db.run("INSERT INTO sessions (token, user_sub, created_at, expires_at) VALUES (?,?,?,?)", [
    token,
    userSub,
    now(),
    expiry(),
  ])
  db.run("UPDATE OR IGNORE claims SET session_token = ? WHERE session_token = ?", [token, old.token])
  db.run("DELETE FROM claims WHERE session_token = ?", [old.token])
  db.run("UPDATE OR IGNORE consents SET session_token = ? WHERE session_token = ?", [token, old.token])
  db.run("DELETE FROM consents WHERE session_token = ?", [old.token])
  db.run("UPDATE OR IGNORE journey_access SET session_token = ? WHERE session_token = ?", [token, old.token])
  db.run("DELETE FROM journey_access WHERE session_token = ?", [old.token])
  db.run("UPDATE trips SET created_by_token = ? WHERE created_by_token = ?", [token, old.token])
  db.run("UPDATE journeys SET created_by_token = ? WHERE created_by_token = ?", [token, old.token])
  db.run("DELETE FROM sessions WHERE token = ?", [old.token])
  return token
}

// ---------- access ----------
// ADR-0004 lives here: trips open two ways (password consent, member claim —
// Linked Members exempt from the password) and journeys grant read access to
// every member Trip, upgradeable by claiming.

export const linkedMember = (s: Session, tripToken: string): Member | null =>
  s.user_sub
    ? (db
        .query<Member, [string, string]>("SELECT * FROM members WHERE trip_token = ? AND user_sub = ?")
        .get(tripToken, s.user_sub) ?? null)
    : null

export function myMember(s: Session, trip: Trip): Member | null {
  const l = linkedMember(s, trip.token)
  if (l) {
    return l
  }
  const claim = db
    .query<{ member_id: string }, [string, string]>(
      "SELECT member_id FROM claims WHERE session_token = ? AND trip_token = ?"
    )
    .get(s.token, trip.token)
  return claim ? (qMember.get(claim.member_id) ?? null) : null
}

// Password access: Linked members are exempt; others need consent at the
// current password version.
export function hasAccess(s: Session, trip: Trip): boolean {
  if (!trip.password_hash) {
    return true
  }
  if (linkedMember(s, trip.token)) {
    return true
  }
  const c = db
    .query<{ password_ver: number }, [string, string]>(
      "SELECT password_ver FROM consents WHERE session_token = ? AND trip_token = ?"
    )
    .get(s.token, trip.token)
  return c?.password_ver === trip.password_ver
}

// Trips the session may open (journey trip-picker, accessible-trips route).
export function accessibleTrips(s: Session): Trip[] {
  const consented = db
    .query<{ trip_token: string }, [string]>("SELECT trip_token FROM consents WHERE session_token = ?")
    .all(s.token)
    .map((r) => r.trip_token)
  const linked = s.user_sub
    ? db
        .query<{ trip_token: string }, [string]>("SELECT trip_token FROM members WHERE user_sub = ?")
        .all(s.user_sub)
        .map((r) => r.trip_token)
    : []
  const tokens = [...new Set([...consented, ...linked])]
  return tokens.map((t) => qTrip.get(t)).filter((t): t is Trip => !!t && hasAccess(s, t))
}

// Journey viewer: session opened a shared journey link (grant) or can already
// open a member trip. Trip access implies journey access, not vice versa.
export function journeyGrant(s: Session, journeyToken: string): boolean {
  return !!db
    .query("SELECT 1 FROM journey_access WHERE session_token = ? AND journey_token = ?")
    .get(s.token, journeyToken)
}
export function journeyAccess(s: Session, j: Journey): boolean {
  return journeyGrant(s, j.token) || journeyTrips(j).some((t) => hasAccess(s, t))
}

// A journey link grants read access to all member trips; edit still needs
// the trip's own password or a member claim (which grants edit access).
function canViewTrip(s: Session, trip: Trip): boolean {
  if (hasAccess(s, trip)) {
    return true
  }
  const jt = db
    .query<{ journey_token: string }, [string]>("SELECT journey_token FROM journey_trips WHERE trip_token = ?")
    .get(trip.token)
  return !!jt && journeyGrant(s, jt.journey_token)
}

// ---------- consent writes (the grant side of ADR-0004) ----------
export function grantConsent(s: Session, trip: Trip): void {
  db.run("INSERT OR REPLACE INTO consents (session_token, trip_token, password_ver) VALUES (?,?,?)", [
    s.token,
    trip.token,
    trip.password_ver,
  ])
}
export function revokeConsents(trip: Trip): void {
  db.run("DELETE FROM consents WHERE trip_token = ?", [trip.token])
}
export function grantJourneyAccess(s: Session, j: Journey): void {
  db.run("INSERT OR IGNORE INTO journey_access (session_token, journey_token, created_at) VALUES (?,?,?)", [
    s.token,
    j.token,
    now(),
  ])
}

// The journey-level actor: the signed-in user's name (email fallback), else the
// claimed member's name (a claim is the journey-level identity), else null (anon).
export function journeyActor(s: Session): string | null {
  if (s.user_sub) {
    const u = db.query<{ name: string }, [string]>("SELECT name FROM users WHERE email = ?").get(s.user_sub)
    return u?.name ?? s.user_sub
  }
  const c = db
    .query<{ member_id: string }, [string]>("SELECT member_id FROM claims WHERE session_token = ?")
    .get(s.token)
  if (c) {
    return qMember.get(c.member_id)?.name ?? null
  }
  return null
}

// ---------- the resolver seam ----------
// Every entity id a route accepts resolves to its Trip in one place, then the
// view/edit tier applies. Callers get {trip, me, edit} or a ready Response.
export type EntityRef =
  | { trip: string }
  | { expense: string }
  | { item: string }
  | { photo: string }
  | { member: string }
  | { settlement: string }

export type TripAccess = { trip: Trip; me: Member | null; edit: boolean }

const childTrip = (sql: string) => (id: string) =>
  db.query<{ trip_token: string }, [string]>(sql).get(id)?.trip_token ?? null
// keyof over the union gives only common keys (= never) — name them.
type EntityKind = "trip" | "expense" | "item" | "photo" | "member" | "settlement"

const entityTripToken: Record<EntityKind, (id: string) => string | null> = {
  trip: (id: string) => id,

  expense: childTrip("SELECT trip_token FROM expenses WHERE id = ?"),
  item: childTrip(`SELECT e.trip_token FROM items i JOIN expenses e ON e.id = i.expense_id WHERE i.id = ?`),
  photo: childTrip(`SELECT e.trip_token FROM expense_photos p JOIN expenses e ON e.id = p.expense_id WHERE p.id = ?`),
  member: childTrip("SELECT trip_token FROM members WHERE id = ?"),
  settlement: childTrip("SELECT trip_token FROM settlements WHERE id = ?"),
}

const notFoundFor: Record<EntityKind, [number, ErrorCode]> = {
  trip: [404, "trip_not_found"],
  expense: [404, "expense_not_found"],
  item: [404, "item_not_found"],
  photo: [404, "photo_not_found"],
  member: [404, "member_not_found"],
  settlement: [404, "settlement_not_found"],
}

const json = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), {
    ...init,
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
  })
const err = (status: number, error: ErrorCode, extra: object = {}) => json({ error, ...extra }, { status })

export function resolveTrip(s: Session, ref: EntityRef, tier: "view" | "edit"): TripAccess | Response {
  const kind = Object.keys(ref)[0] as EntityKind
  const token = entityTripToken[kind]((ref as Record<string, string | undefined>)[kind] ?? "")
  const trip = token ? qTrip.get(token) : null
  if (!trip) {
    const [st, code] = notFoundFor[kind]
    return err(st, code)
  }
  if (tier === "edit" && !hasAccess(s, trip)) {
    return err(401, "password_required", { protected: true })
  }
  if (tier === "view" && !canViewTrip(s, trip)) {
    return err(401, "password_required", { protected: true })
  }
  return { trip, me: myMember(s, trip), edit: hasAccess(s, trip) }
}

export function resolveJourney(s: Session, token: string): { j: Journey } | Response {
  const j = qJourney.get(token)
  if (!j) {
    return err(404, "journey_not_found")
  }
  if (!journeyAccess(s, j)) {
    return err(403, "no_access")
  }
  return { j }
}
