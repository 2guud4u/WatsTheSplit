import type { Mailer } from "./auth.ts"
import { decimals } from "./currencies.ts"
import { db } from "./db.ts"
import { journeyBalance, journeyTrips, loadJourneyRows, loadTripRows, tripBalances } from "./ledger.ts"
import type { Journey, Member, Trip } from "./types.ts"

// Payment Nudge firing: after a Trip ends (or after the Journey containing it
// ends), each signed-in Person who still owes gets one kind digest email,
// re-nudged at most every 7 days up to NUDGE_CAP sends. A series that ends
// still owing triggers a Creditor Notice 7 days later: each creditor the
// debtor owes hears "N people still owe you" with the full recomputed list.
// Everything is balance-driven: recomputed fresh at every tick, so a settled
// balance needs no bookkeeping — zero balance sends nothing.
//
// A Nudge Series is per Person (email) across ALL trips and journeys — one
// person, one series — which is what makes joining/leaving a Journey absorb
// pending nudges without double-emails (a journey just folds more debts into
// the digest; the cap already counts everything sent).
//
// Enabled scopes: a standalone Trip with nudge > 0 and an end date, or a
// Journey with nudge > 0 whose member Trips are ALL dated (an undated member
// Trip pauses the journey — there is no "over" to wait for). A Trip inside a
// Journey follows the Journey's setting; its own stored value is inert until
// the Trip leaves the Journey, when the stored value governs again.

export const NUDGE_CAP = 3
export const NUDGE_RENUDGE_GAP_MS = 7 * 864e5
const DAY_MS = 864e5

export type NudgeDeps = { mailer: Mailer; baseUrl: string; now: () => Date }

type DebtItem = {
  /** creditor identity key: "u:<email>" when linked (mergeable across people), else a stable key */
  credKey: string
  credEmail: string | null
  credName: string
  /** "how to pay me" lines, best available (account for Linked Members, member row otherwise) */
  payment: string[]
  amount: number
  currency: string
  where: string
  link: string
}

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
  } catch {
    return `${amount.toFixed(decimals(currency))} ${currency}`
  }
}
const roundTo = (v: number, currency: string) => {
  const f = 10 ** decimals(currency)
  return Math.round(v * f) / f
}

function paymentLines(email: string | null, m: Member): string[] {
  // a Linked Member's Payment Method lives on their account, shared across trips
  const src = email
    ? (db
        .query<{ phone: string | null; venmo: string | null; cash_app: string | null }, [string]>(
          "SELECT phone, venmo, cash_app FROM users WHERE email = ?"
        )
        .get(email) ?? m)
    : m
  const out: string[] = []
  if (src.venmo) {
    out.push(`Venmo: ${src.venmo}`)
  }
  if (src.cash_app) {
    out.push(`Cash App: ${src.cash_app}`)
  }
  if (src.phone) {
    out.push(`Phone: ${src.phone}`)
  }
  return out
}

/** Best available human name for an account: a member name on any trip, else the email handle. */
function personName(email: string): string {
  const m = db.query<{ name: string }, [string]>("SELECT name FROM members WHERE user_sub = ? LIMIT 1").get(email)
  return m?.name ?? email.split("@")[0] ?? email
}

const optOut = (email: string) =>
  !!db.query<{ n: number }, [string]>("SELECT 1 n FROM users WHERE email = ? AND opt_out_nudge = 1").get(email)

// ---------- per-scope debts: who owes whom, right now ----------

function tripOwes(t: Trip): Map<string, DebtItem[]> {
  // link path only; the tick prefixes it with baseUrl when merging
  const link = `/#/t/${t.token}${t.password_text ? `?pw=${encodeURIComponent(t.password_text)}` : ""}`
  const rows = loadTripRows(t)
  const { pairs } = tripBalances(rows)
  const byId = new Map(rows.members.map((m) => [m.id, m]))
  const out = new Map<string, DebtItem[]>()
  for (const p of pairs) {
    const a = byId.get(p.from)
    const b = byId.get(p.to)
    if (!a?.user_sub || !b) {
      continue
    } // only Linked Members get nudged
    const arr = out.get(a.user_sub) ?? []
    arr.push({
      credKey: b.user_sub ? `u:${b.user_sub}` : `m:${b.id}`,
      credEmail: b.user_sub,
      credName: b.name,
      payment: paymentLines(b.user_sub, b),
      amount: p.amount,
      currency: t.settle_currency,
      where: t.name,
      link,
    })
    out.set(a.user_sub, arr)
  }
  return out
}

function journeyOwes(j: Journey): Map<string, DebtItem[]> {
  const link = `/#/j/${j.token}` // link path only; the tick prefixes baseUrl
  const jr = loadJourneyRows(j)
  const { transfers, persons } = journeyBalance(jr)
  const memberById = new Map<string, Member>()
  for (const tr of jr.trips) {
    for (const m of tr.members) {
      memberById.set(m.id, m)
    }
  }
  // a Person's email: any member of theirs that is linked
  const emailOf = (key: string) =>
    (persons
      .get(key)
      ?.memberIds.map((id) => memberById.get(id)?.user_sub)
      .find(Boolean) as string | null) ?? null
  const out = new Map<string, DebtItem[]>()
  for (const tr of transfers) {
    const debtorEmail = emailOf(tr.from_key)
    if (!debtorEmail) {
      continue
    } // only Linked Members get nudged
    const credEmail = emailOf(tr.to_key)
    const payments = new Set<string>()
    for (const id of persons.get(tr.to_key)?.memberIds ?? []) {
      const m = memberById.get(id)
      if (m) {
        for (const l of paymentLines(m.user_sub, m)) {
          payments.add(l)
        }
      }
    }
    const arr = out.get(debtorEmail) ?? []
    arr.push({
      credKey: credEmail ? `u:${credEmail}` : `k:${tr.to_key}`,
      credEmail,
      credName: tr.to,
      payment: [...payments],
      amount: tr.amount,
      currency: jr.journey.settle_currency,
      where: j.name,
      link,
    })
    out.set(debtorEmail, arr)
  }
  return out
}

// ---------- due-scope discovery ----------

type Scope = {
  /** ms epoch when nudges for this scope first fire */
  dueAt: number
  owed: Map<string, DebtItem[]>
}

/** Same unlock instant as Wrapped (end of the end date, local wall time) + the delay. */
const endOfDayMs = (date: string) => Date.parse(`${date}T23:59:59`)

// rollout grace: a trip/journey that existed before nudges shipped anchors its
// END at deploy time — the delay counts from deploy for a trip that already
// ended, so it gets its full delay's grace rather than firing on tick one.
const graceEndMs = (endMs: number, minAt: string | null) => (minAt ? Math.max(endMs, Date.parse(minAt)) : endMs)

function scopes(nowMs: number): { enabled: Scope[]; due: Scope[] } {
  const enabled: Scope[] = []
  const journeys = db
    .query<Journey & { nudge: number; nudge_min_at: string | null }, []>("SELECT * FROM journeys WHERE nudge > 0")
    .all()
  const inJourney = new Set(
    db
      .query<{ trip_token: string }, []>("SELECT trip_token FROM journey_trips")
      .all()
      .map((r) => r.trip_token)
  )
  for (const j of journeys) {
    const trips = journeyTrips(j)
    let end = 0
    for (const t of trips) {
      if (!t.end_date) {
        // undated member trip: the journey is never over — nudges pause
        end = -1
        break
      }
      end = Math.max(end, endOfDayMs(t.end_date))
    }
    if (end < 0) {
      continue
    } // member trips stay silent while the journey is paused
    enabled.push({
      dueAt: graceEndMs(end, j.nudge_min_at ?? null) + j.nudge * DAY_MS,
      owed: journeyOwes(j),
    })
  }
  // standalone trips only: journey membership ships the nudge
  const trips = db
    .query<Trip & { nudge: number }, []>("SELECT * FROM trips WHERE nudge > 0 AND end_date IS NOT NULL")
    .all()
    .filter((t) => !inJourney.has(t.token))
  for (const t of trips) {
    if (!t.end_date) {
      continue
    } // the query already filters; belt for the types
    enabled.push({
      dueAt: graceEndMs(endOfDayMs(t.end_date), t.nudge_min_at) + t.nudge * DAY_MS,
      owed: tripOwes(t),
    })
  }
  return { enabled, due: enabled.filter((s) => s.dueAt <= nowMs) }
}

// ---------- email copy (kind, never nagging) ----------

function nudgeText(name: string, items: DebtItem[]): string {
  const label = items[0]?.where ?? "trip"
  const lines = items.map(
    (i) =>
      `  \u2022 ${money(i.amount, i.currency)} to ${i.credName}${i.payment.length ? ` (${i.payment.join(", ")})` : ""} \u2014 ${i.where}`
  )
  return `Hi ${name},

Your ${label} has ended, and a few balances are still open. Whenever you get
a chance \u2014 no rush at all \u2014 here is what you still owe:

${lines.join("\n")}

Open it to settle up: ${items[0]?.link ?? ""}

Just a friendly nudge so nothing gets forgotten.
\u2014 WatsTheSplit
`
}

function noticeText(name: string, debtors: { name: string; amount: number; currency: string; link: string }[]): string {
  const lines = debtors.map((d) => `  \u2022 ${money(d.amount, d.currency)} from ${d.name}`)
  return `Hi ${name},

A quick update from WatsTheSplit: ${debtors.length} ${debtors.length === 1 ? "person" : "people"} ${debtors.length === 1 ? "still owes" : "still owe"} you:

${lines.join("\n")}

Reminders have been sent. Thanks for your patience.
Open it to see the details: ${debtors[0]?.link ?? ""}

\u2014 WatsTheSplit
`
}

// ---------- the tick ----------

type NudgeRow = { email: string; sends: number; last_sent_at: string | null; notice_sent_at: string | null }

/**
 * One pass of the Payment Nudge service: fires due Nudge Series sends and
 * Creditor Notices. State advances only after a successful send, so a mailer
 * failure retries on the next tick. Returns the number of emails sent.
 */
const owingAmount = (creds?: Map<string, DebtItem>) =>
  !!creds && [...creds.values()].some((i) => roundTo(i.amount, i.currency) !== 0)

export async function runNudgeTick(deps: NudgeDeps): Promise<number> {
  const { mailer, baseUrl, now } = deps
  const nowMs = now().getTime()
  let sent = 0

  const { enabled, due } = scopes(nowMs)
  // merge a scope set into per-debtor creditor digests (same creditor across
  // scopes sums; e.g. the same Person owed in two trips of a journey)
  const merge = (scopeList: Scope[]) => {
    const byDebtor = new Map<string, Map<string, DebtItem>>()
    for (const s of scopeList) {
      for (const [email, items] of s.owed) {
        const creds = byDebtor.get(email) ?? new Map<string, DebtItem>()
        for (const i of items) {
          const c = creds.get(i.credKey)
          if (c) {
            c.amount += i.amount
          } else {
            creds.set(i.credKey, { ...i, link: `${baseUrl}${i.link}` })
          }
        }
        byDebtor.set(email, creds)
      }
    }
    return byDebtor
  }
  const dueDebts = merge(due)
  // creditor lists are the full enabled picture (minus the owner's off trips),
  // not just due scopes: "everyone who still owes you"
  const allDebts = merge(enabled)

  // ---------- nudges: first at scope due, then every 7 days, cap NUDGE_CAP ----------
  for (const [email, creds] of dueDebts) {
    if (optOut(email) || !owingAmount(creds)) {
      continue
    }
    const st = db.query<NudgeRow, [string]>("SELECT * FROM nudge_state WHERE email = ?").get(email)
    const sends = st?.sends ?? 0
    if (sends >= NUDGE_CAP) {
      continue
    }
    if (sends > 0 && !(st?.last_sent_at && nowMs - Date.parse(st.last_sent_at) >= NUDGE_RENUDGE_GAP_MS)) {
      continue
    }
    const items = [...creds.values()].map((i) => ({ ...i, amount: roundTo(i.amount, i.currency) }))
    try {
      await mailer(
        email,
        `A friendly reminder about your ${items[0]?.where ?? "trip"} balances`,
        nudgeText(personName(email), items)
      )
      sent++
    } catch {
      continue // mailer down: leave state untouched, retry next tick
    }
    db.run(
      `INSERT INTO nudge_state (email, sends, last_sent_at) VALUES (?,?,?)
       ON CONFLICT(email) DO UPDATE SET sends = excluded.sends, last_sent_at = excluded.last_sent_at`,
      [email, sends + 1, now().toISOString()]
    )
  }

  // ---------- creditor notices: 7 days after the capped series, if still owed ----------
  const notified = new Set<string>() // at most one notice per creditor per tick
  for (const st of db.query<NudgeRow, [number]>("SELECT * FROM nudge_state WHERE sends >= ?").all(NUDGE_CAP)) {
    if (st.notice_sent_at !== null) {
      continue
    }
    if (!st.last_sent_at || nowMs - Date.parse(st.last_sent_at) < NUDGE_RENUDGE_GAP_MS) {
      continue
    }
    const owing = allDebts.get(st.email)
    if (!owing || !owingAmount(owing)) {
      db.run("DELETE FROM nudge_state WHERE email = ?", [st.email]) // paid up before the notice: series over
      continue
    }
    // note: the debtor's own opt-out doesn't gate this — notices go to their
    // creditors, who never opted out of it; each creditor's optOut is checked below
    // the capped person's creditors hear about it; each gets the full recomputed
    // list of everyone who still owes them. notice_sent_at is stamped only when
    // every send succeeded: a mailer failure retries the whole notice next tick
    // (a creditor already reached may get a duplicate — safer than losing theirs).
    let noticeFailed = false
    for (const c of owing.values()) {
      if (!c.credEmail || optOut(c.credEmail) || notified.has(c.credEmail)) {
        continue
      }
      notified.add(c.credEmail)
      const debtors: { name: string; amount: number; currency: string; link: string }[] = []
      for (const [debtorEmail, creds] of allDebts) {
        for (const item of creds.values()) {
          if (item.credKey === `u:${c.credEmail}`) {
            debtors.push({
              name: personName(debtorEmail),
              amount: roundTo(item.amount, item.currency),
              currency: item.currency,
              link: item.link,
            })
          }
        }
      }
      try {
        await mailer(c.credEmail, "On WatsTheSplit, people still owe you", noticeText(personName(c.credEmail), debtors))
        sent++
      } catch {
        noticeFailed = true
      }
    }
    if (!noticeFailed) {
      db.run("UPDATE nudge_state SET notice_sent_at = ? WHERE email = ?", [now().toISOString(), st.email])
    }
  }

  // notice already out and the person has since settled: series complete, free
  // them (a genuinely new trip's debt can start a fresh series)
  for (const st of db.query<NudgeRow, []>("SELECT * FROM nudge_state WHERE notice_sent_at IS NOT NULL").all()) {
    if (!owingAmount(allDebts.get(st.email))) {
      db.run("DELETE FROM nudge_state WHERE email = ?", [st.email])
    }
  }

  return sent
}

/** Boot pass + a pass every 15 minutes; overlapping ticks are skipped, not queued. */
export function startNudgeLoop(deps: NudgeDeps) {
  let ticking = false
  const fire = () => {
    if (ticking) {
      return
    }
    ticking = true
    runNudgeTick(deps)
      .catch((error: unknown) => {
        console.error("nudge tick failed:", error)
      })
      .finally(() => {
        ticking = false
      })
  }
  fire()
  setInterval(fire, 15 * 60_000).unref()
}
