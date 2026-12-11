// In-process app tests: :memory: db + captured mailer. No process spawn,
// no sleeps. Covers what smoke.ts can't reach: the email-code sign-in flow
// (rate limit, wrong code, claim→Linked promotion) and the legacy-path redirect.

import { historyEntrySentence } from "../client/utils/format.ts"
import { createApp } from "../server/app.ts"
import { captureMailer } from "../server/auth.ts"
import { openDb } from "../server/db.ts"
import type { HistoryEntry, JourneyHistoryEntry } from "../shared/wire.ts"

let failures = 0
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) {
    console.log(`  ok  ${name}`)
  } else {
    failures++
    console.log(`FAIL  ${name}`, extra ?? "")
  }
}

const DIST = new URL("../dist", import.meta.url).pathname

function newApp(now?: () => string) {
  openDb(":memory:")
  const { mailer, sent } = captureMailer()
  const app = createApp({ mailer, baseUrl: "http://test", dist: DIST, ...(now ? { now } : {}) })
  return { app, sent }
}

class Dev {
  cookie = ""
  constructor(private app: (req: Request) => Promise<Response>) {}
  async req(method: string, path: string, body?: unknown) {
    const res = await this.app(
      new Request(`http://test${path}`, {
        method,
        headers: {
          "x-wts": "1",
          ...(this.cookie ? { cookie: this.cookie } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
    )
    const sc = res.headers.get("set-cookie")
    if (sc) {
      this.cookie = sc.split(";")[0]
    }
    const data: unknown = await res.json().catch(() => ({}))
    return { status: res.status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : {} }
  }
  get(p: string) {
    return this.req("GET", p)
  }
  post(p: string, b?: unknown) {
    return this.req("POST", p, b ?? {})
  }
  patch(p: string, b: unknown) {
    return this.req("PATCH", p, b)
  }
  async postRaw(p: string, buf: Uint8Array, contentType: string) {
    const res = await this.app(
      new Request(`http://test${p}`, {
        method: "POST",
        headers: { "x-wts": "1", "content-type": contentType, ...(this.cookie ? { cookie: this.cookie } : {}) },
        body: buf,
      })
    )
    const data: unknown = await res.json().catch(() => ({}))
    return { status: res.status, data: data && typeof data === "object" ? (data as Record<string, unknown>) : {} }
  }
  async raw(p: string) {
    return this.app(new Request(`http://test${p}`, { headers: this.cookie ? { cookie: this.cookie } : {} }))
  }
}

const codeOf = (text: string) => /code is ([A-Z0-9]{4})/.exec(text)?.[1] ?? ""
const str = (v: unknown) => (typeof v === "string" ? v : "")

// ---- config + legacy-path redirect ----
{
  const { app } = newApp()
  const r = await app(new Request("http://test/api/config"))
  const cfg = (await r.json()) as Record<string, unknown>
  check("config responds", r.status === 200)
  check("config baseUrl", cfg.baseUrl === "http://test")
}
{
  const { app } = newApp()
  const r = await app(new Request("http://test/watsthesplit"))
  const html = await r.text()
  check("legacy prefix serves redirect page", r.status === 200 && html.includes("location.replace"))
  check("redirect targets baseUrl root", html.includes(JSON.stringify("http://test/")))
  const r2 = await app(new Request("http://test/watsthesplit/api/config"))
  const html2 = await r2.text()
  check(
    "legacy prefix shadows even API paths",
    r2.status === 200 && !html2.includes('"baseUrl"') && html2.includes("location.replace")
  )
  const r3 = await app(new Request("http://test/watsthesplit/anything?x=1"))
  const html3 = await r3.text()
  check("redirect keeps path tail and query", html3.includes(JSON.stringify("http://test/anything?x=1")))
}

// ---- CSRF ----
{
  const { app } = newApp()
  const r = await app(
    new Request("http://test/api/auth/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co" }),
    })
  )
  check("POST without x-wts rejected", r.status === 403)
}

// ---- email sign-in: the whole flow, unreachable in smoke ----
{
  const { app, sent } = newApp()
  const d = new Dev(app)

  const bad = await d.post("/api/auth/email", { email: "notanemail" })
  check("bad email 400", bad.status === 400)

  const send = await d.post("/api/auth/email", { email: "User@Example.com" })
  check("code sent", send.status === 200)
  check("email went to lowercase address", sent[0]?.to === "user@example.com")
  const code = codeOf(sent[0]?.text ?? "")
  check("code shape", /^[A-Z0-9]{4}$/.test(code), sent[0]?.text)

  const wrong = await d.post("/api/auth/email/verify", { email: "user@example.com", code: "ZZZZ" })
  check("wrong code 403", wrong.status === 403 && wrong.data.error === "wrong_code")

  const ok = await d.post("/api/auth/email/verify", { email: "user@example.com", code })
  check("verify ok", ok.status === 200)
  check("session cookie set", d.cookie.includes("wts_session="))

  const me = await d.get("/api/me")
  const u = me.data.user
  check("me shows user", !!u && typeof u === "object" && "email" in u && u.email === "user@example.com")

  // code is single-use
  const again = await d.post("/api/auth/email/verify", { email: "user@example.com", code })
  check("code single-use", again.status === 400 && again.data.error === "no_code")

  // sign out clears
  await d.post("/api/auth/signout")
  const me2 = await d.get("/api/me")
  check("signout clears user", me2.data.user === null)
}

// ---- session rotation at sign-in (anti-fixation) ----
{
  const { app, sent } = newApp()
  const d = new Dev(app)
  await d.post("/api/auth/email", { email: "rot@x.co" })
  const code = codeOf(sent.at(-1)?.text ?? "")
  const before = d.cookie
  const v = await d.post("/api/auth/email/verify", { email: "rot@x.co", code })
  check("verify ok", v.status === 200)
  check("token rotates at sign-in", d.cookie !== before, d.cookie)
  // the pre-auth cookie is dead: a browser with only the old token is anonymous
  const old = new Dev(app)
  old.cookie = before
  const meOld = await old.get("/api/me")
  check("old token not authenticated", meOld.data.user === null, meOld.data)
  const meNew = await d.get("/api/me")
  const u = meNew.data.user
  check("new token authenticated", !!u && typeof u === "object" && "email" in u && u.email === "rot@x.co")
}

// ---- security headers ----
{
  const { app } = newApp()
  const r = await app(new Request("http://test/api/config"))
  check("CSP on API responses", (r.headers.get("content-security-policy") ?? "").includes("frame-ancestors 'none'"))
  check("nosniff on API responses", r.headers.get("x-content-type-options") === "nosniff")
  const html = await app(new Request("http://test/"))
  check("CSP on SPA fallback", (html.headers.get("content-security-policy") ?? "").includes("default-src 'self'"))
}

// ---- trip-password throttle ----
{
  const { app } = newApp()
  const d = new Dev(app)
  const t = await d.post("/api/trips", { name: "Th", trip_currency: "USD", settle_currency: "USD", password: "pw" })
  const token = str(t.data.token)
  for (let i = 0; i < 10; i++) {
    await d.post(`/api/trips/${token}/password`, { password: "guess" })
  }
  const blocked = await d.post(`/api/trips/${token}/password`, { password: "pw" })
  check("11th attempt throttled even if right", blocked.status === 429 && blocked.data.error === "too_many_passwords")
}

// ---- oversize JSON body rejected ----
{
  const { app } = newApp()
  const d = new Dev(app)
  const big = { name: "x", pad: "a".repeat(2 * 1024 * 1024) }
  const r = await d.post("/api/trips", big)
  check("oversize JSON 413", r.status === 413 && r.data.error === "too_large")
}

// ---- rate limit: 3 sends per email per hour ----
{
  const { app } = newApp()
  const d = new Dev(app)
  for (let i = 0; i < 3; i++) {
    await d.post("/api/auth/email", { email: "spam@x.co" })
  }
  const fourth = await d.post("/api/auth/email", { email: "spam@x.co" })
  check("4th send rate-limited", fourth.status === 429 && fourth.data.error === "too_many_codes")
}

// ---- send failure surfaces as 502 ----
{
  openDb(":memory:")
  const app = createApp({
    mailer: async () => {
      throw new Error("resend_403 unverified domain")
    },
    baseUrl: "http://test",
    dist: DIST,
  })
  const d = new Dev(app)
  const r = await d.post("/api/auth/email", { email: "x@y.co" })
  check("mailer failure → 502 send_failed", r.status === 502 && r.data.error === "send_failed")
  // nothing stored: verify reports no_code, not expired/wrong
  const v = await d.post("/api/auth/email/verify", { email: "x@y.co", code: "AAAA" })
  check("no code stored on failure", v.status === 400 && v.data.error === "no_code")
}

// ---- sign-in promotes claimed members to Linked Members ----
{
  const { app, sent } = newApp()
  const d = new Dev(app)
  const trip = await d.post("/api/trips", {
    name: "T",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
  })
  check("trip created", trip.status === 200, trip.data)
  const token = str(trip.data.token)

  // claim a placeholder member on this device
  const claim = await d.post(`/api/trips/${token}/claim`, { name: "Alice" })
  check("claimed member", claim.status === 200, claim.data)
  const memberId = str(claim.data.member_id)

  // sign in on the same device
  await d.post("/api/auth/email", { email: "alice@x.co" })
  const code = codeOf(sent.at(-1)?.text ?? "")
  const v = await d.post("/api/auth/email/verify", { email: "alice@x.co", code })
  check("signed in", v.status === 200)

  // the claimed member is now linked to the account
  const view = await d.get(`/api/trips/${token}`)
  const members = Array.isArray(view.data.members) ? view.data.members : []
  const linked = members.find((m) => typeof m === "object" && m !== null && "id" in m && m.id === memberId)
  check(
    "claim promoted to linked",
    !!linked && typeof linked === "object" && "linked" in linked && linked.linked === true,
    view.data.members
  )

  // reselect while signed in: claiming another member moves the link
  const add = await d.post(`/api/trips/${token}/members`, { name: "Bob" })
  const bobId = str(add.data.id)
  const re = await d.post(`/api/trips/${token}/claim`, { member_id: bobId })
  check("signed-in re-claim ok", re.status === 200, re.data)
  const view2 = await d.get(`/api/trips/${token}`)
  const ms2 = Array.isArray(view2.data.members) ? view2.data.members : []
  const aliceRow = ms2.find((m) => typeof m === "object" && m !== null && "id" in m && m.id === memberId)
  const bobRow = ms2.find((m) => typeof m === "object" && m !== null && "id" in m && m.id === bobId)
  check(
    "old member unlinked",
    !!aliceRow && typeof aliceRow === "object" && "linked" in aliceRow && aliceRow.linked === false,
    view2.data.members
  )
  check(
    "new member linked + is me",
    !!bobRow &&
      typeof bobRow === "object" &&
      "linked" in bobRow &&
      bobRow.linked === true &&
      typeof view2.data.me === "object" &&
      view2.data.me !== null &&
      "id" in view2.data.me &&
      view2.data.me.id === bobId,
    view2.data
  )
}

// ---- ADR-0004 access matrix: journey link → view member trips → claim upgrades ----
{
  const { app } = newApp()
  const owner = new Dev(app)
  const viewer = new Dev(app)

  const tr = await owner.post("/api/trips", {
    name: "T1",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    members: "Alice,Bob",
  })
  const token = str(tr.data.token)
  const jr = await owner.post("/api/journeys", { name: "J", trip_tokens: [token] })
  check("journey created", jr.status === 200, jr.data)
  const jToken = str(jr.data.token)

  // expense + photo under owner, so we can test viewer photo access
  const tr2 = await owner.get(`/api/trips/${token}`)
  const members = Array.isArray(tr2.data.members) ? tr2.data.members : []
  const payer = members.find((m) => typeof m === "object" && m !== null && "name" in m && m.name === "Alice")
  const payerId = payer && typeof payer === "object" && "id" in payer ? str(payer.id) : ""
  const ex = await owner.post(`/api/trips/${token}/expenses`, {
    name: "Dinner",
    currency: "USD",
    total_minor: 1000,
    payer_member_id: payerId,
  })
  check("expense created", ex.status === 200, ex.data)
  const expenseId = str(ex.data.id)
  // real PNG magic — uploads are accepted on bytes, not the declared type
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
  const ph = await owner.postRaw(`/api/expenses/${expenseId}/photos`, png, "image/png")
  check("photo uploaded", ph.status === 200, ph.data)
  // SVG masquerading as image/png is stored bytes-decided → rejected
  const svg = new TextEncoder().encode("<svg onload=alert(1)></svg>")
  const phBad = await owner.postRaw(`/api/expenses/${expenseId}/photos`, svg, "image/png")
  check("non-image bytes rejected", phBad.status === 400 && phBad.data.error === "not_image", phBad.data)
  const photoId = str(ph.data.id)

  // before join: viewer has no access anywhere
  const v0 = await viewer.get(`/api/trips/${token}`)
  check("viewer blocked before join", v0.status === 401)

  // open the journey link → read access to member trips
  const join = await viewer.post(`/api/journeys/${jToken}/join`)
  check("join ok", join.status === 200)
  const vj = await viewer.get(`/api/journeys/${jToken}`)
  check("viewer reads journey", vj.status === 200)
  const v1 = await viewer.get(`/api/trips/${token}`)
  check("viewer reads member trip", v1.status === 200 && v1.data.access === "view")

  // viewer reads expense + photo: photo GET is view tier, not edit
  const ve = await viewer.get(`/api/expenses/${expenseId}`)
  check("viewer reads expense", ve.status === 200 && ve.data.access === "view")
  const vp = await viewer.raw(`/api/photos/${photoId}`)
  check("viewer reads photo", vp.status === 200 && vp.headers.get("content-type") === "image/png")

  // viewer gets the SSE stream: events are view tier, not edit
  const vsse = await viewer.raw(`/api/trips/${token}/events`)
  check("viewer SSE streams", vsse.status === 200 && vsse.headers.get("content-type") === "text/event-stream")
  await vsse.body?.cancel()

  // but cannot mutate
  const vm = await viewer.post(`/api/trips/${token}/expenses`, { name: "x", currency: "USD", total_minor: 1 })
  check("viewer cannot mutate", vm.status === 401)

  // claim upgrades the viewer to edit on that trip
  const vc = await viewer.post(`/api/trips/${token}/claim`, { name: "Carol" })
  check("viewer claims member", vc.status === 200, vc.data)
  const vm2 = await viewer.post(`/api/trips/${token}/expenses`, { name: "x", currency: "USD", total_minor: 1 })
  check("claimed viewer can mutate", vm2.status === 200)

  // password rotation revokes consents; stale-consent trips must not list journeys
  await owner.patch(`/api/trips/${token}/settings`, { password: "pw2" })
  const mj = await viewer.get("/api/my-journeys")
  const stillViewer = Array.isArray(mj.data.journeys) ? mj.data.journeys : []
  check("viewer keeps journey via grant", stillViewer.length === 1, mj.data)

  // stranger with only a stale consent sees nothing
  const stranger = new Dev(app)
  await stranger.post(`/api/trips/${token}/password`, { password: "pw" }) // fails: wrong password now
  const sj = await stranger.get("/api/my-journeys")
  check("stranger sees no journeys", Array.isArray(sj.data.journeys) && sj.data.journeys.length === 0)
}

// ---- Trip History: a payment names its payer, not the member who recorded it ----
{
  const { app } = newApp()
  const d = new Dev(app)
  const trip = await d.post("/api/trips", {
    name: "History",
    members: ["Jia", "Sophia", "Oak"],
    trip_currency: "USD",
    settle_currency: "JPY",
    password: "pw",
  })
  const path = `/api/trips/${str(trip.data.token)}`
  const detail = await d.get(path)
  const members = detail.data.members as { id: string; name: string }[]
  const member = (name: string) => members.find((m) => m.name === name)!.id

  const expense = await d.post(`${path}/expenses`, { name: "Dinner", total_minor: 2000 })
  const expensePath = `/api/expenses/${str(expense.data.id)}`
  await d.post(`${path}/claim`, { member_id: member("Jia") })

  const payment = await d.post(`${path}/settlements`, {
    from_member: member("Sophia"),
    to_member: member("Oak"),
    amount_minor: 2500,
  })
  await d.req("DELETE", `/api/settlements/${str(payment.data.id)}`)

  const item = await d.post(`${expensePath}/items`, { name: "tea" })
  const itemPath = `/api/items/${str(item.data.id)}`
  await d.patch(itemPath, { name: "coffee" })
  await d.req("DELETE", itemPath)
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const photo = await d.postRaw(`${expensePath}/photos`, png, "image/png")
  await d.req("DELETE", `/api/photos/${str(photo.data.id)}`)

  const { data } = await d.get(`${path}/history`)
  const rows = data.history as HistoryEntry[]
  for (const kind of ["created", "deleted"] as const) {
    const row = rows.find((e) => e.entity_type === "settlement" && e.kind === kind)
    const sentence = row && historyEntrySentence(row)
    check(`payment ${kind} shows the fact in settlement currency`, sentence === "Sophia paid Oak · 2500 JPY", sentence)
  }
  const sentences = rows.map(historyEntrySentence)
  for (const sentence of [
    "Someone added Dinner",
    "Jia added item tea to Dinner",
    "Jia edited item coffee on Dinner",
    "Jia removed item coffee from Dinner",
    "Jia added a photo to Dinner",
    "Jia removed a photo from Dinner",
  ]) {
    check(`history says "${sentence}"`, sentences.includes(sentence), sentences)
  }
}

// ---- journey history: records who merged / unmerged / removed / dissolved ----
// Regression: the unmerge / trip-removal / dissolve that silently wipe
// journey_merges must leave an auditable trail, so "who unmerged it" is
// answerable from the journey history section.
{
  const { app } = newApp()
  const d = new Dev(app)

  const h = (r: { data: Record<string, unknown> }) => r.data.history as JourneyHistoryEntry[]

  // two password trips; consent (entering the password) grants edit
  const t1 = await d.post("/api/trips", { name: "T1", trip_currency: "USD", settle_currency: "USD", password: "pw" })
  const t2 = await d.post("/api/trips", { name: "T2", trip_currency: "USD", settle_currency: "USD", password: "pw" })
  check("trips created", t1.status === 200 && t2.status === 200, t1.data)
  const token1 = str(t1.data.token)
  const token2 = str(t2.data.token)

  const c1 = await d.post(`/api/trips/${token1}/members`, { name: "Oak" })
  const c2 = await d.post(`/api/trips/${token2}/members`, { name: "Oak" })
  check("Oak added to both trips", c1.status === 200 && c2.status === 200)
  const oak1 = str(c1.data.id)
  const oak2 = str(c2.data.id)
  // claim the existing Oak member in T1 → this session is "Oak", the journey actor
  const cl = await d.post(`/api/trips/${token1}/claim`, { member_id: oak1 })
  check("claimed Oak", cl.status === 200, cl.data)

  const jr = await d.post("/api/journeys", { name: "J", trip_tokens: [token1, token2] })
  check("journey created", jr.status === 200, jr.data)
  const jToken = str(jr.data.token)

  // a new journey's History starts with its own creation, not empty
  const h0 = await d.get(`/api/journeys/${jToken}/history`)
  const created0 = (h0.data.history as JourneyHistoryEntry[])[0]
  check("journey creation recorded", created0?.kind === "created" && created0.entity_name === "J", h0.data)
  check(
    "creation names the founding trips",
    created0 ? historyEntrySentence(created0) === "Oak created J with T1, T2" : false,
    created0 && historyEntrySentence(created0)
  )

  // merge the two Oak members
  const m = await d.post(`/api/journeys/${jToken}/merge`, { member_ids: [oak1, oak2] })
  check("merged", m.status === 200, m.data)
  const gid = str(m.data.group_id)

  // unmerge one
  await d.req("DELETE", `/api/journeys/${jToken}/merge/${oak1}`, {})
  const h1 = await d.get(`/api/journeys/${jToken}/history`)
  const kinds1 = h(h1).map((e) => e.kind)
  check("history shows merge + unmerge", kinds1.includes("merge") && kinds1.includes("unmerge"))
  check(
    "history shows a single name for merged copies",
    h(h1).map(historyEntrySentence).includes("Oak merged Oak into one person")
  )

  const un = h(h1).find((e) => e.kind === "unmerge")
  check("unmerge names the member + actor", un !== undefined && un.entity_name === "Oak")
  check("unmerge actor is the claimed name", un?.by === "Oak")

  // remove a trip: its merge state is wiped, and the history records what was lost
  await d.req("DELETE", `/api/journeys/${jToken}/trips/${token2}`)
  const h2 = await d.get(`/api/journeys/${jToken}/history`)
  const removed = h(h2).find((e) => e.kind === "trip_removed")
  check("trip removal recorded", removed !== undefined && removed.entity_name === "T2")
  const wiped = removed?.new_value
  check("trip removal records what was unmerged", wiped?.kind === "list" && wiped.items.includes("Oak"), wiped)
  check(
    "history names the member unmerged by trip removal",
    !!removed && historyEntrySentence(removed) === "Oak removed T2 from the journey (unmerged Oak)"
  )

  // rename
  await d.patch(`/api/journeys/${jToken}/settings`, { name: "J2" })
  const h3 = await d.get(`/api/journeys/${jToken}/history`)
  const rn = h(h3).find((e) => e.kind === "renamed")
  check("rename recorded", rn?.new_value?.kind === "text" && rn.new_value.text === "J2")

  // dissolve
  const dis = await d.req("DELETE", `/api/journeys/${jToken}`, { name: "J2" })
  check("journey dissolved", dis.status === 200, dis.data)
}
// ---- journey trip dates: the JourneyView lists every member trip's dates, and
// a range picked on the journey page round-trips through the trip's own Settings ----
{
  // the trips array is untyped at the boundary; rows are read by guarded access
  type TripRow = Record<string, unknown>
  const rowsOf = (data: Record<string, unknown>): TripRow[] =>
    Array.isArray(data.trips)
      ? data.trips.filter((t): t is TripRow => !!t && typeof t === "object" && "token" in t)
      : []
  const { app } = newApp()
  const d = new Dev(app)
  const mk = (name: string, start?: string, end?: string) =>
    d.post("/api/trips", {
      name,
      trip_currency: "USD",
      settle_currency: "USD",
      password: "pw",
      start_date: start ?? null,
      end_date: end ?? null,
    })
  const t1 = str((await mk("Lisbon", "2026-05-04", "2026-05-09")).data.token)
  const t2 = str((await mk("Tokyo")).data.token)
  const jToken = str((await d.post("/api/journeys", { name: "J", trip_tokens: [t1, t2] })).data.token)

  const view = await d.get(`/api/journeys/${jToken}`)
  const lisbon = rowsOf(view.data).find((t) => t.token === t1)
  const tokyo = rowsOf(view.data).find((t) => t.token === t2)
  check(
    "journey view carries the dated trip's dates",
    lisbon?.start_date === "2026-05-04" && lisbon?.end_date === "2026-05-09",
    lisbon
  )
  check("journey view carries the undated trip as null", tokyo?.start_date === null && tokyo?.end_date === null, tokyo)

  // the calendar on the journey page writes through Trip Settings; the view reflects it
  const p = await d.patch(`/api/trips/${t2}/settings`, { start_date: "2026-06-01", end_date: "2026-06-12" })
  check("trip dates patch ok", p.status === 200, p.data)
  const view2 = await d.get(`/api/journeys/${jToken}`)
  const tokyo2 = rowsOf(view2.data).find((t) => t.token === t2)
  check(
    "picked range shows on the journey",
    tokyo2?.start_date === "2026-06-01" && tokyo2?.end_date === "2026-06-12",
    tokyo2
  )
}

// ---- Wrapped is gated by the server clock and the current Trip end dates ----
{
  let instant = "2026-05-09T23:59:59.999Z"
  const { app } = newApp(() => instant)
  const d = new Dev(app)
  const makeTrip = async (name: string, end_date: string) => {
    const created = await d.post("/api/trips", {
      name,
      trip_currency: "USD",
      settle_currency: "USD",
      password: "pw",
      end_date,
    })
    const path = `/api/trips/${str(created.data.token)}`
    const payer = await d.post(`${path}/members`, { name: "Alice" })
    await d.post(`${path}/members`, { name: "Bob" })
    const expense = await d.post(`${path}/expenses`, {
      name: "Dinner",
      currency: "USD",
      total_minor: 1000,
      payer_member_id: str(payer.data.id),
    })
    check(`${name} expense created`, expense.status === 200, expense.data)
    const enabled = await d.patch(`${path}/settings`, { fun_leaderboard: true })
    check(`${name} Wrapped enabled`, enabled.status === 200, enabled.data)
    return { token: str(created.data.token), path }
  }
  const earlier = await makeTrip("Earlier Trip", "2026-05-09")
  const later = await makeTrip("Later Trip", "2026-05-12")
  const created = await d.post("/api/journeys", { name: "Journey", trip_tokens: [later.token, earlier.token] })
  const journeyPath = `/api/journeys/${str(created.data.token)}`
  const enabled = await d.patch(`${journeyPath}/settings`, { fun_leaderboard: true })
  check("Journey Wrapped enabled", enabled.status === 200, enabled.data)

  const hasReview = (view: { status: number; data: Record<string, unknown> }, expenseCount: number) => {
    const fun = view.data.fun as { review?: { expenseCount?: number } } | null | undefined
    return view.status === 200 && fun?.review?.expenseCount === expenseCount
  }
  const tripBefore = await d.get(earlier.path)
  check("Trip Wrapped is hidden 1 ms before UTC midnight", tripBefore.status === 200 && tripBefore.data.fun === null)
  instant = "2026-05-10T00:00:00.000Z"
  check("Trip Wrapped unlocks at UTC midnight with a review", hasReview(await d.get(earlier.path), 1))

  instant = "2026-05-12T23:59:59.999Z"
  const journeyBefore = await d.get(journeyPath)
  check(
    "Journey Wrapped waits for the latest Trip's UTC midnight",
    journeyBefore.status === 200 &&
      journeyBefore.data.wrapped_at === "2026-05-13T00:00:00.000Z" &&
      journeyBefore.data.fun === null,
    journeyBefore.data
  )
  instant = "2026-05-13T00:00:00.000Z"
  check("Journey Wrapped unlocks with both Trips in review", hasReview(await d.get(journeyPath), 2))

  for (const end_date of [null, "2026-02-30", "2026-05-12T00:00:00Z"]) {
    const saved = await d.patch(`${later.path}/settings`, { end_date })
    const trip = await d.get(later.path)
    const journey = await d.get(journeyPath)
    check(
      `Clearing or invalidating a date pauses enabled Wrapped (end_date: ${end_date})`,
      saved.status === 200 &&
        trip.status === 200 &&
        trip.data.fun === null &&
        journey.status === 200 &&
        journey.data.wrapped_at === null &&
        journey.data.fun === null
    )
  }
  await d.patch(`${later.path}/settings`, { end_date: "2026-05-12" })
  check("Restoring the date brings back Trip Wrapped without re-enabling", hasReview(await d.get(later.path), 1))
  check("Restoring the date brings back Journey Wrapped without re-enabling", hasReview(await d.get(journeyPath), 2))

  await d.patch(`${later.path}/settings`, { fun_leaderboard: false })
  await d.patch(`${journeyPath}/settings`, { fun_leaderboard: false })
  const tripDisabled = await d.get(later.path)
  const journeyDisabled = await d.get(journeyPath)
  check("Disabled Trip Wrapped stays hidden past cutoff", tripDisabled.status === 200 && tripDisabled.data.fun === null)
  check(
    "Disabled Journey Wrapped keeps its cutoff but hides the board",
    journeyDisabled.status === 200 &&
      journeyDisabled.data.wrapped_at === "2026-05-13T00:00:00.000Z" &&
      journeyDisabled.data.fun === null
  )
}

console.log(failures ? `\n${failures} FAILED` : "\nAll checks passed")
process.exit(failures ? 1 : 0)
