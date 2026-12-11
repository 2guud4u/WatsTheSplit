// Payment Nudge tests at the two pre-agreed seams:
//   1. runNudgeTick({mailer, baseUrl, now}) — the firing engine, clock injected.
//   2. the HTTP settings surface (PATCH trip/journey settings, PUT /me).
// In-process app, :memory: db, captured mailer — same harness as test/app.ts.

import { createApp } from "../server/app.ts"
import type { SentMail } from "../server/auth.ts"
import { captureMailer } from "../server/auth.ts"
import { openDb } from "../server/db.ts"
import { runNudgeTick } from "../server/nudge.ts"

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

function newApp() {
  openDb(":memory:")
  const { mailer, sent } = captureMailer()
  const app = createApp({ mailer, baseUrl: "http://test", dist: DIST })
  return { app, mailer, sent }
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
  put(p: string, b: unknown) {
    return this.req("PUT", p, b)
  }
  del(p: string, b?: unknown) {
    return this.req("DELETE", p, b ?? {})
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : "")
const codeOf = (text: string) => /code is ([A-Z0-9]{4})/.exec(text)?.[1] ?? ""
const nudgesTo = (sent: SentMail[], email: string) => sent.filter((s) => s.to === email)

async function signIn(d: Dev, mailer: { sent: SentMail[] }, email: string) {
  await d.post("/api/auth/email", { email })
  const code = codeOf(mailer.sent.at(-1)?.text ?? "")
  const v = await d.post("/api/auth/email/verify", { email, code })
  if (v.status !== 200) {
    throw new Error(`sign-in failed for ${email}: ${JSON.stringify(v)}`)
  }
}

// A signed-in Alice + a plain Bob on a dated trip; Bob paid, Alice owes $5.
async function owedTrip(app: (req: Request) => Promise<Response>, sent: SentMail[]) {
  const alice = new Dev(app)
  await signIn(alice, { sent }, "alice@x.co")
  const tr = await alice.post("/api/trips", {
    name: "Kyoto",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    end_date: "2026-01-01",
    members: "Alice,Bob",
  })
  const token = str(tr.data.token)
  const view = await alice.get(`/api/trips/${token}`)
  const members = (view.data.members ?? []) as { id: string; name: string }[]
  const aliceId = members.find((mm) => mm.name === "Alice")?.id ?? ""
  const bobId = members.find((mm) => mm.name === "Bob")?.id ?? ""
  const cl = await alice.post(`/api/trips/${token}/claim`, { member_id: aliceId }) // links Alice to the account
  if (cl.status !== 200) {
    throw new Error(`claim failed: ${JSON.stringify(cl.data)}`)
  }
  const ex = await alice.post(`/api/trips/${token}/expenses`, {
    name: "Ramen",
    currency: "USD",
    total_minor: 1000,
    payer_member_id: bobId,
  })
  if (ex.status !== 200) {
    throw new Error(`expense failed: ${JSON.stringify(ex.data)}`)
  }
  void cl
  return { alice, token, bobId }
}

// trip end 2026-01-01 (local wall-clock 23:59:59) + 3d delay → due Jan 4 23:59:59
const jan5 = () => new Date("2026-01-05T12:00:00")

// ---- slice 1: trip-scope firing ----
{
  const { app, mailer, sent } = newApp()
  const { alice, token } = await owedTrip(app, sent)
  sent.length = 0 // drop the sign-in code mail

  // before the delay: nothing fires
  let n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-02T12:00:00") })
  check("no nudge before trip end + delay", n === 0 && sent.length === 0)

  // due: one kind digest to the signed-in debtor
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: jan5 })
  const first = nudgesTo(sent, "alice@x.co")
  check("first nudge fires at end + 3 days", n === 1 && first.length === 1, sent)
  check(
    "nudge names creditor, amount, and trip",
    /Bob/.test(first[0]?.text ?? "") && /\$5\.00/.test(first[0]?.text ?? "") && /Kyoto/.test(first[0]?.text ?? ""),
    first[0]?.text
  )
  check("nudge links back to the trip", (first[0]?.text ?? "").includes(`http://test/#/t/${token}`))
  void alice

  // idempotent on the same day
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-05T18:00:00") })
  check("no re-nudge on a later tick of the same day", n === 0 && nudgesTo(sent, "alice@x.co").length === 1)

  // re-nudge only after 7 days
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-09T12:00:00") })
  check("no re-nudge before 7 days", n === 0)
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-13T00:00:00") })
  check("re-nudge after 7 days", n === 1 && nudgesTo(sent, "alice@x.co").length === 2)
}

// ---- slice 2: journey scope + ownership gates ----
{
  const { app, mailer, sent } = newApp()
  const { alice, token } = await owedTrip(app, sent)
  const anon = new Dev(app)

  // trip nudge ships only from the trip owner: Bob has edit access but isn't the creator
  const bob = new Dev(app)
  await signIn(bob, { sent }, "bob@x.co")
  await bob.post(`/api/trips/${token}/password`, { password: "pw" })
  const bobView = await bob.get(`/api/trips/${token}`)
  const bobM = ((bobView.data.members ?? []) as { id: string; name: string }[]).find((mm) => mm.name === "Bob")
  await bob.post(`/api/trips/${token}/claim`, { member_id: bobM?.id ?? "" })
  const notMine = await bob.patch(`/api/trips/${token}/settings`, { nudge: 0 })
  check(
    "non-owner cannot change trip nudge",
    notMine.status === 403 && notMine.data.error === "only_creator",
    notMine.data
  )

  // off: nothing fires
  const off = await alice.patch(`/api/trips/${token}/settings`, { nudge: 0 })
  check("owner turns nudge off", off.status === 200)
  sent.length = 0
  let n = await runNudgeTick({ mailer, baseUrl: "http://test", now: jan5 })
  check("off trip never nudges", n === 0 && nudgesTo(sent, "alice@x.co").length === 0, sent)

  // enabling without an end date fails
  const t2 = await alice.post("/api/trips", {
    name: "Osaka",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    members: "Alice,Bob",
  })
  const token2 = str(t2.data.token)
  const noDate = await alice.patch(`/api/trips/${token2}/settings`, { nudge: 7 })
  check(
    "enable without end date → end_date_required",
    noDate.status === 400 && noDate.data.error === "end_date_required"
  )

  // the journey owns its member trips: trip-level patch refused, journey patch gated
  await alice.patch(`/api/trips/${token2}/settings`, { end_date: "2026-01-10" })
  const jr = await alice.post("/api/journeys", { name: "Asia 2026", trip_tokens: [token, token2] })
  check("journey created", jr.status === 200, jr.data)
  const jToken = str(jr.data.token)
  const tripPatch = await alice.patch(`/api/trips/${token}/settings`, { nudge: 7 })
  check("member trip nudge is journey-owned", tripPatch.status === 403 && tripPatch.data.error === "no_access")
  const stranger = await anon.patch(`/api/journeys/${jToken}/settings`, { nudge: 7 })
  check("stranger blocked from journey settings", stranger.status === 403, stranger.data)

  // journey view exposes the setting + ownership
  const jv = await alice.get(`/api/journeys/${jToken}`)
  const jobj = jv.data.journey as Record<string, unknown>
  check("journey exposes nudge + is_creator", jobj?.nudge === 3 && jobj?.is_creator === true, jobj)

  // journey end = latest member trip (Jan 10 23:59:59) + 3d delay → due Jan 13
  sent.length = 0
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-11T12:00:00") })
  check("no nudge before journey end", n === 0)
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-14T12:00:00") })
  const jd = nudgesTo(sent, "alice@x.co")
  check("journey nudge fires after journey end + 3d", n === 1 && jd.length === 1, sent)
  check(
    "digest says owed in the Journey",
    /Asia 2026/.test(jd[0]?.text ?? "") && /Bob/.test(jd[0]?.text ?? ""),
    jd[0]?.text
  )
  check("journey nudge links to the journey", (jd[0]?.text ?? "").includes(`http://test/#/j/${jToken}`))

  // an undated member trip pauses the journey (adding it is allowed; the enable
  // check only guards turning nudges on — ADR-0001)
  const t3 = await alice.post("/api/trips", {
    name: "Nara",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    members: "Alice,Bob",
  })
  const token3 = str(t3.data.token)
  const add = await alice.post(`/api/journeys/${jToken}/trips`, { trip_token: token3 })
  check("undated trip joins a nudging journey (allowed, pauses)", add.status === 200, add.data)
  sent.length = 0
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-03-01T12:00:00") })
  check("undated member trip pauses journey nudges", n === 0 && nudgesTo(sent, "alice@x.co").length === 0, sent)

  // date it: the journey un-pauses
  await alice.patch(`/api/trips/${token3}/settings`, { end_date: "2026-02-01" })
  n = await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-03-01T12:00:00") })
  check("dating the trip un-pauses the journey", n === 1 && nudgesTo(sent, "alice@x.co").length === 1)
}

// ---- slice 3: cap, Creditor Notice, settle-to-zero, opt-out ----
// Kyoto: Alice owes Bob $10 (unlinked) and Carol $20 (linked) — explicit full
// shares so no one else owes anything.
async function threeWay(app: (req: Request) => Promise<Response>, sent: SentMail[]) {
  const alice = new Dev(app)
  await signIn(alice, { sent }, "alice@x.co")
  const tr = await alice.post("/api/trips", {
    name: "Kyoto",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    end_date: "2026-01-01",
    members: "Alice,Bob,Carol",
  })
  const token = str(tr.data.token)
  const view = await alice.get(`/api/trips/${token}`)
  const ms = (view.data.members ?? []) as { id: string; name: string }[]
  const id = (n: string) => ms.find((mm) => mm.name === n)?.id ?? ""
  await alice.post(`/api/trips/${token}/claim`, { member_id: id("Alice") })
  for (const [name, payer, total] of [
    ["Ramen", id("Bob"), 1000],
    ["Taxi", id("Carol"), 2000],
  ] as const) {
    const ex = await alice.post(`/api/trips/${token}/expenses`, {
      name,
      currency: "USD",
      total_minor: total,
      payer_member_id: payer,
    })
    // Alice's fixed share = the whole total; everyone else's equal-rest is 0
    await alice.put(`/api/expenses/${str(ex.data.id)}/shares`, { member_id: id("Alice"), share_minor: total })
  }
  // Carol signs in and links (she'll be a notice recipient)
  const carol = new Dev(app)
  await signIn(carol, { sent }, "carol@x.co")
  await carol.post(`/api/trips/${token}/password`, { password: "pw" })
  await carol.post(`/api/trips/${token}/claim`, { member_id: id("Carol") })
  sent.length = 0
  return { alice, carol, token, id }
}

{
  const { app, mailer, sent } = newApp()
  const { alice, carol } = await threeWay(app, sent)

  // nudge 1 (Jan 5), 2 (Jan 12), 3 (Jan 19) — then silence for the debtor
  for (const d of ["2026-01-05", "2026-01-12", "2026-01-19"]) {
    await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date(`${d}T12:00:00`) })
  }
  check("three nudges then cap", nudgesTo(sent, "alice@x.co").length === 3, sent.length)
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-22T12:00:00") })
  check("no fourth nudge after the cap", nudgesTo(sent, "alice@x.co").length === 3)
  // digest names both creditors and their amounts
  check(
    "digest lists every creditor",
    /Bob/.test(sent[0]?.text ?? "") &&
      /\$10\.00 to Bob/.test(sent[0]?.text ?? "") &&
      /\$20\.00 to Carol/.test(sent[0]?.text ?? ""),
    sent[0]?.text
  )
  check(
    "no one else is nudged",
    sent.every((s) => s.to === "alice@x.co"),
    sent.map((s) => s.to)
  )

  // 7 days after the final nudge: creditors hear who still owes them
  sent.length = 0
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-26T12:00:00") })
  check("debtor gets nothing more", nudgesTo(sent, "alice@x.co").length === 0)
  const notice = sent.filter((s) => s.subject.includes("still owe"))
  check("linked creditor gets exactly one notice", notice.length === 1 && notice[0]?.to === "carol@x.co", notice)
  check(
    "notice lists everyone who still owes Carol",
    /1 person still owes you/.test(notice[0]?.text ?? "") && /\$20\.00 from Alice/.test(notice[0]?.text ?? ""),
    notice[0]?.text
  )
  check("unlinked Bob is never emailed", nudgesTo(sent, "bob@x.co").length === 0)
  // only one notice per creditor, not repeated on later ticks
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-27T12:00:00") })
  check("notice is once, not repeated", sent.filter((s) => s.subject.includes("still owe")).length === 1)
}

{
  // settle to zero before the notice → no notice ever
  const { app, mailer, sent } = newApp()
  const { alice, token, id } = await threeWay(app, sent)
  for (const d of ["2026-01-05", "2026-01-12", "2026-01-19"]) {
    await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date(`${d}T12:00:00`) })
  }
  sent.length = 0
  // recorded Settlements cover both debts: balance-driven, nothing to say
  await alice.post(`/api/trips/${token}/settlements`, {
    from_member: id("Alice"),
    to_member: id("Bob"),
    amount_minor: 1000,
  })
  await alice.post(`/api/trips/${token}/settlements`, {
    from_member: id("Alice"),
    to_member: id("Carol"),
    amount_minor: 2000,
  })
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-26T12:00:00") })
  check("settled in time: no creditor notice", sent.filter((s) => s.subject.includes("still owe")).length === 0, sent)
}

{
  // opt-out mutes everything for that account
  const { app, mailer, sent } = newApp()
  const { alice, carol } = await threeWay(app, sent)
  const put = await alice.put("/api/me", { opt_out_nudge: true })
  check(
    "opt-out saved",
    put.status === 200 && put.data.user && (put.data.user as Record<string, unknown>).opt_out_nudge === true,
    put.data
  )
  sent.length = 0
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-05T12:00:00") })
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-12T12:00:00") })
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-19T12:00:00") })
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-26T12:00:00") })
  check("opted-out debtor is never nudged", nudgesTo(sent, "alice@x.co").length === 0)
  void carol
}

// ---- slice 3b: journey join absorbs a trip series (no double-emails) ----
{
  const { app, mailer, sent } = newApp()
  const { alice, token } = await owedTrip(app, sent)
  sent.length = 0
  await runNudgeTick({ mailer, baseUrl: "http://test", now: jan5 })
  check("trip nudge 1 before the journey forms", nudgesTo(sent, "alice@x.co").length === 1)

  // Bali joins a journey that ends later; the journey absorbs the series
  const bali = await alice.post("/api/trips", {
    name: "Bali",
    trip_currency: "USD",
    settle_currency: "USD",
    password: "pw",
    end_date: "2026-01-20",
    members: "Alice,Bob",
  })
  const jr = await alice.post("/api/journeys", { name: "Asia", trip_tokens: [token, str(bali.data.token)] })
  const jToken = str(jr.data.token)
  // journey due = Jan 20 + 3 = Jan 23 23:59:59; series continues: nudge 2, one digest
  sent.length = 0
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-24T12:00:00") })
  const dig = nudgesTo(sent, "alice@x.co")
  check(
    "absorbed: next nudge is the journey digest",
    dig.length === 1,
    sent.map((s) => s.to)
  )
  check(
    "digest covers the whole journey",
    /Asia/.test(dig[0]?.text ?? "") && (dig[0]?.text ?? "").includes(`/#/j/${jToken}`)
  )

  // dissolve: Kyoto falls back to its stored setting; history is kept — no new
  // email before the 7-day gap would allow it anyway
  await alice.del(`/api/journeys/${jToken}`, { name: "Asia" })
  sent.length = 0
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-24T18:00:00") })
  check("no double-email after dissolve", nudgesTo(sent, "alice@x.co").length === 0, sent)
  await runNudgeTick({ mailer, baseUrl: "http://test", now: () => new Date("2026-01-31T12:00:00") })
  check("series continues on the trip schedule", nudgesTo(sent, "alice@x.co").length === 1)
}

console.log(failures ? `\n${failures} FAILED` : "\nAll checks passed")
process.exit(failures ? 1 : 0)
