// Journey routes: accessible-trips, member-suggestions, CRUD, join, merge,
// settings, and the live trip access.

import type { JourneyMemberRow, MergeHint } from "../../shared/wire.ts"
import {
  accessibleTrips,
  grantJourneyAccess,
  hasAccess,
  journeyAccess,
  journeyActor,
  resolveJourney,
} from "../access.ts"
import { db, stmt } from "../db.ts"
import { journeyHistory } from "../history.ts"
import { expensePayload, journeyBalance, journeyTrips, loadJourneyRows } from "../ledger.ts"
import { abort, logJourneyChange, mutateJourney } from "../mutate.ts"
import { notifyJourney, notifyTrip } from "../notify.ts"
import type { Route, RouteCtx } from "../routes.ts"
import type { Journey, Trip } from "../types.ts"
import { journeyBoard } from "../wrapped.ts"
import { tripWrappedCutoff } from "../wrappedTime.ts"

function mergeHintsFor(members: readonly JourneyMemberRow[]): MergeHint[] {
  const byName = new Map<string, JourneyMemberRow[]>()
  for (const member of members) {
    const name = member.name.toLowerCase()
    const sameName = byName.get(name)
    if (sameName) {
      sameName.push(member)
    } else {
      byName.set(name, [member])
    }
  }

  const hints: MergeHint[] = []
  for (const group of byName.values()) {
    const first = group[0]
    if (!first || !group.some((member) => member.key !== first.key)) {
      continue
    }
    hints.push({
      name: first.name,
      member_ids: group.map((member) => member.id),
      trips: [...new Set(group.map((member) => member.trip_name))],
    })
  }
  return hints
}

export function routes(ctx: RouteCtx): Route[] {
  const { json, err, now, qTrip, qJourney, paymentOfMember, memberIsUsed } = ctx
  return [
    [
      /^\/api\/accessible-trips$/,
      "GET",
      async (_req, _m, _body, s) => {
        const jOf = stmt<{ journey_token: string; name: string }, [string]>(
          "SELECT jt.journey_token, j.name FROM journey_trips jt JOIN journeys j ON j.token = jt.journey_token WHERE jt.trip_token = ?"
        )
        return json({
          trips: accessibleTrips(s).map((t) => {
            const j = jOf.get(t.token)
            return {
              token: t.token,
              name: t.name,
              settle_currency: t.settle_currency,
              journey: j ? { token: j.journey_token, name: j.name } : null,
            }
          }),
        })
      },
    ],
    // distinct member names across this session's accessible trips, most-used first
    [
      /^\/api\/member-suggestions$/,
      "GET",
      async (_req, _m, _body, s) => {
        const trips = accessibleTrips(s)
        if (!trips.length) {
          return json({ suggestions: [] })
        }
        const q = stmt<{ name: string; n: number }, [string]>(
          "SELECT name, COUNT(*) n FROM members WHERE trip_token = ? GROUP BY name COLLATE NOCASE"
        )
        const counts = new Map<string, { name: string; n: number }>()
        for (const t of trips) {
          for (const r of q.all(t.token)) {
            const k = r.name.toLowerCase()
            const cur = counts.get(k) ?? { name: r.name, n: 0 }
            cur.n += r.n
            counts.set(k, cur)
          }
        }
        return json({
          suggestions: [...counts.values()].sort((a, b) => b.n - a.n).map((x) => x.name),
        })
      },
    ],
    [
      /^\/api\/journeys$/,
      "POST",
      async (_req, _m, body, s) => {
        const name = String(body.name ?? "").trim()
        const wanted = Array.isArray(body.trip_tokens) ? body.trip_tokens.map(String) : []
        const allowed = new Map(accessibleTrips(s).map((t) => [t.token, t]))
        const picked = [...new Set(wanted)].map((t) => allowed.get(t)).filter((t): t is Trip => !!t)
        if (!picked.length) {
          return err(400, "no_trips")
        }
        // A Journey has no currency of its own: every trip must settle in the same one.
        const sc = picked[0]?.settle_currency ?? ""
        if (picked.some((t) => t.settle_currency !== sc)) {
          return err(400, "settle_currency_mismatch")
        }
        const tokens = picked.map((t) => t.token)
        const token = crypto.randomUUID().replaceAll("-", "").slice(0, 16)
        return mutateJourney(token, () => {
          // the creating session is the Journey Owner (mirrors trips.created_by_token)
          db.run(
            "INSERT INTO journeys (token, name, settle_currency, created_at, created_by_token) VALUES (?,?,?,?,?)",
            [token, name, sc, now(), s.token]
          )
          for (const tt of tokens) {
            db.run("INSERT OR IGNORE INTO journey_trips (journey_token, trip_token) VALUES (?,?)", [token, tt])
          }
          // A journey's History has to start with its own creation: the trips it
          // was founded with are the baseline every later add/remove is measured
          // against.
          logJourneyChange(
            token,
            "created",
            { name },
            null,
            null,
            { kind: "list", items: picked.map((t) => t.name) },
            journeyActor(s)
          )
          return json({ token })
        })
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)$/,
      "GET",
      async (_req, m, _body, s) => {
        const gj = resolveJourney(s, m[1] ?? "")
        if (gj instanceof Response) {
          return gj
        }
        const j = gj.j
        const jr = loadJourneyRows(j)
        const trips = jr.trips
        const balance = journeyBalance(jr)
        const { persons, keyOf, transfers } = balance
        const members: JourneyMemberRow[] = []
        const myMemberIds: string[] = []
        const claim = db.query("SELECT 1 FROM claims WHERE session_token = ? AND member_id = ?")
        for (const { trip, members: tripMembers } of trips) {
          for (const member of tripMembers) {
            if ((s.user_sub && member.user_sub === s.user_sub) || claim.get(s.token, member.id)) {
              myMemberIds.push(member.id)
            }
            members.push({
              id: member.id,
              name: member.name,
              trip_name: trip.name,
              key: keyOf(member),
              linked: !!member.user_sub,
              opted_out_fun: !!member.opted_out_fun,
              payment: paymentOfMember(member),
            })
          }
        }
        let wrappedAt: number | null = null
        for (const { trip } of trips) {
          const cutoff = tripWrappedCutoff(trip.end_date)
          if (cutoff === null) {
            wrappedAt = null
            break
          }
          if (wrappedAt === null || cutoff > wrappedAt) {
            wrappedAt = cutoff
          }
        }
        return json({
          journey: {
            token: j.token,
            name: j.name,
            settle_currency: j.settle_currency,
            fun_leaderboard: !!j.fun_leaderboard,
            nudge: j.nudge ?? 3,
            // a creatorless journey (predates owners): any member can ship it once and becomes the owner
            is_creator: j.created_by_token === null || j.created_by_token === s.token,
          },
          signed_in: !!s.user_sub,
          wrapped_at: wrappedAt === null ? null : new Date(wrappedAt).toISOString(),
          fun:
            j.fun_leaderboard && wrappedAt !== null && Date.parse(now()) >= wrappedAt
              ? journeyBoard(jr, myMemberIds, balance)
              : null,
          trips: trips.map((tr) => ({
            token: tr.trip.token,
            name: tr.trip.name,
            settle_currency: tr.trip.settle_currency,
            start_date: tr.trip.start_date,
            end_date: tr.trip.end_date,
            access: hasAccess(s, tr.trip) ? "edit" : "view",
            members: tr.members.map((mm) => ({
              id: mm.id,
              name: mm.name,
              linked: !!mm.user_sub,
              used: memberIsUsed(tr.trip.token, mm.id),
              opted_out_fun: !!mm.opted_out_fun,
            })),
            expenses: tr.expenses.map((e) => expensePayload(tr, e, false)),
          })),
          persons: [...persons.entries()].map(([k, p]) => ({ key: k, ...p })),
          members,
          mergeHints: mergeHintsFor(members),
          my_member_ids: myMemberIds,
          transfers,
          // trips this session could add; mismatched currencies listed but blocked
          mergeableTrips: accessibleTrips(s)
            .filter((t) => !db.query("SELECT 1 FROM journey_trips WHERE trip_token = ?").get(t.token))
            .map((t) => ({ token: t.token, name: t.name, settle_currency: t.settle_currency })),
        })
      },
    ],
    // journey history: every journey-level change (creation, merge, unmerge,
    // dissolve, trip add/remove, rename, Wrapped toggle, nudge setting), newest
    // first. The journey access gate (resolveJourney) is the same as the main
    // journey GET.
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/history$/,
      "GET",
      async (_req, m, _body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        return json({ history: journeyHistory(g.j.token) })
      },
    ],
    // journeys this session can open: via a journey-link grant or a member trip
    [
      /^\/api\/my-journeys$/,
      "GET",
      async (_req, _m, _body, s) => {
        const granted = db
          .query<{ journey_token: string }, [string]>(
            "SELECT journey_token FROM journey_access WHERE session_token = ?"
          )
          .all(s.token)
          .map((r) => r.journey_token)
        const viaTrips = db
          .query<{ journey_token: string }, [string, string | null]>(
            `SELECT DISTINCT jt.journey_token FROM journey_trips jt
       WHERE jt.trip_token IN (
         SELECT trip_token FROM consents WHERE session_token = ?
         UNION SELECT trip_token FROM members WHERE user_sub = ?)`
          )
          .all(s.token, s.user_sub)
          .map((r) => r.journey_token)
        // filter through journeyAccess: a consent at a stale password_ver must not list
        const journeys = [...new Set([...granted, ...viaTrips])]
          .map((t) => qJourney.get(t))
          .filter((j): j is Journey => !!j && journeyAccess(s, j))
          .map((j) => ({ token: j.token, name: j.name, settle_currency: j.settle_currency }))
        return json({ journeys })
      },
    ],
    // journey link: opening it (POST join) grants read access to every member trip
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/join$/,
      "POST",
      async (_req, m, _body, s) => {
        const j = qJourney.get(m[1] ?? "")
        if (!j) {
          return err(404, "journey_not_found")
        }
        grantJourneyAccess(s, j)
        notifyJourney(j.token)
        return json({ ok: true })
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/trips$/,
      "POST",
      async (_req, m, body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        const tt = String(body.trip_token ?? "")
        const t = qTrip.get(tt)
        if (!t) {
          return err(404, "trip_not_found")
        }
        if (!hasAccess(s, t)) {
          return err(403, "no_trip_access")
        }
        if (db.query("SELECT 1 FROM journey_trips WHERE trip_token = ?").get(tt)) {
          return err(409, "already_in_journey")
        }
        if (t.settle_currency !== j.settle_currency) {
          return err(400, "settle_currency_mismatch")
        }
        return mutateJourney(j.token, () => {
          db.run("INSERT INTO journey_trips (journey_token, trip_token) VALUES (?,?)", [j.token, tt])
          logJourneyChange(j.token, "trip_added", { name: t.name }, null, null, null, journeyActor(s))
          return json({ ok: true })
        })
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/trips\/([A-Za-z0-9]+)$/,
      "DELETE",
      async (_req, m, _body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        const t = db.query<{ name: string }, [string]>("SELECT name FROM trips WHERE token = ?").get(m[2] ?? "")
        if (!t) {
          return err(404, "trip_not_found")
        }
        const r = mutateJourney(j.token, () => {
          // Removing a trip also unmerges its members — the merge state that
          // was silently lost here is what the history section records.
          const wiped = db
            .query<{ name: string }, [string, string]>(
              "SELECT m.name FROM members m JOIN journey_merges jm ON jm.member_id = m.id WHERE jm.journey_token = ? AND m.trip_token = ?"
            )
            .all(j.token, m[2] ?? "")
            .map((x) => x.name)
          db.run("DELETE FROM journey_trips WHERE journey_token = ? AND trip_token = ?", [j.token, m[2] ?? ""])
          db.run(
            "DELETE FROM journey_merges WHERE journey_token = ? AND member_id IN (SELECT id FROM members WHERE trip_token = ?)",
            [j.token, m[2] ?? ""]
          )
          logJourneyChange(
            j.token,
            "trip_removed",
            { name: t.name },
            null,
            null,
            wiped.length > 0 ? { kind: "list", items: wiped } : { kind: "none" },
            journeyActor(s)
          )
          return json({ ok: true })
        })
        if (!(r instanceof Response) || r.status < 400) {
          notifyTrip(m[2] ?? "")
        }
        return r
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/merge$/,
      "POST",
      async (_req, m, body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        const ids = Array.isArray(body.member_ids) ? body.member_ids : []
        type MergeMember = { id: string; name: string; group_id: string | null }
        const memberInJourney = stmt<MergeMember, [string, string]>(
          `SELECT m.id, m.name, jm.group_id
           FROM members m
           JOIN journey_trips jt ON jt.trip_token = m.trip_token
           LEFT JOIN journey_merges jm ON jm.journey_token = jt.journey_token AND jm.member_id = m.id
           WHERE jt.journey_token = ? AND m.id = ?`
        )
        const members: MergeMember[] = []
        for (const id of ids) {
          const member = memberInJourney.get(j.token, String(id))
          if (member) {
            members.push(member)
          }
        }
        if (members.length < 2) {
          return err(400, "need_two_members")
        }
        const groupId = members.find((member) => member.group_id !== null)?.group_id ?? crypto.randomUUID()
        return mutateJourney(j.token, () => {
          const putMerge = stmt(
            "INSERT OR REPLACE INTO journey_merges (journey_token, member_id, group_id) VALUES (?,?,?)"
          )
          const names: string[] = []
          for (const { id, name } of members) {
            putMerge.run(j.token, id, groupId)
            names.push(name)
          }
          logJourneyChange(
            j.token,
            "merge",
            { name: names[0] ?? "" },
            null,
            null,
            { kind: "list", items: names },
            journeyActor(s)
          )
          return json({ ok: true, group_id: groupId })
        })
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/merge\/([A-Za-z0-9-]+)$/,
      "DELETE",
      async (_req, m, _body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        const memberId = m[2] ?? ""
        return mutateJourney(j.token, () => {
          const member = db
            .query<{ name: string; trip_name: string | null }, [string]>(
              `SELECT m.name, t.name AS trip_name
               FROM members m LEFT JOIN trips t ON t.token = m.trip_token
               WHERE m.id = ?`
            )
            .get(memberId)
          db.run("DELETE FROM journey_merges WHERE journey_token = ? AND member_id = ?", [j.token, memberId])
          if (member) {
            logJourneyChange(
              j.token,
              "unmerge",
              { name: member.name },
              null,
              null,
              { kind: "text", text: `${member.name} (from ${member.trip_name ?? "?"})` },
              journeyActor(s)
            )
          }
          return json({ ok: true })
        })
      },
    ],
    // journey settings: rename + Journey Wrapped toggle. Dissolving a journey
    // only removes the grouping — its trips are untouched.
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)\/settings$/,
      "PATCH",
      async (_req, m, body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        const name = body.name !== undefined ? String(body.name ?? "").trim() : null
        if (body.name !== undefined && !name) {
          return err(400, "bad_name")
        }
        return mutateJourney(j.token, () => {
          if (name !== null) {
            logJourneyChange(
              j.token,
              "renamed",
              { name },
              "name",
              { kind: "text", text: j.name },
              { kind: "text", text: name },
              journeyActor(s)
            )
            db.run("UPDATE journeys SET name = ? WHERE token = ?", [name, j.token])
          }
          if (body.fun_leaderboard) {
            const dates = stmt<{ end_date: string | null }, [string]>(
              `SELECT t.end_date FROM journey_trips jt JOIN trips t ON t.token = jt.trip_token
               WHERE jt.journey_token = ?`
            ).all(j.token)
            if (!dates.length || dates.some((t) => tripWrappedCutoff(t.end_date) === null)) {
              abort(err(400, "end_date_required"))
            }
          }
          if (body.fun_leaderboard !== undefined) {
            logJourneyChange(
              j.token,
              "wrapped",
              { name: j.name },
              "wrapped",
              { kind: "boolean", value: !!j.fun_leaderboard },
              { kind: "boolean", value: !!body.fun_leaderboard },
              journeyActor(s)
            )
            db.run("UPDATE journeys SET fun_leaderboard = ? WHERE token = ?", [body.fun_leaderboard ? 1 : 0, j.token])
          }
          if (body.nudge !== undefined) {
            // Payment Nudge ships from the Journey Owner (ADR-0001). Journeys
            // created before owners existed have no creator: the first member
            // to ship the setting claims ownership (mirrors trip creation).
            if (j.created_by_token && j.created_by_token !== s.token) {
              abort(err(403, "only_creator"))
            }
            if (!j.created_by_token) {
              db.run("UPDATE journeys SET created_by_token = ? WHERE token = ?", [s.token, j.token])
            }
            const n = Number(body.nudge)
            if (n !== 0 && n !== 3 && n !== 7) {
              abort(err(400, "bad_nudge"))
            }
            // Nudging means there is an "over" to wait for — every member trip dated.
            if (
              n &&
              stmt<{ found: number }, [string]>(
                `SELECT 1 AS found FROM journey_trips jt JOIN trips t ON t.token = jt.trip_token
                 WHERE jt.journey_token = ? AND t.end_date IS NULL LIMIT 1`
              ).get(j.token)
            ) {
              abort(err(400, "end_date_required"))
            }
            if (n !== (j.nudge ?? 3)) {
              logJourneyChange(
                j.token,
                "nudge",
                { name: j.name },
                "nudge",
                { kind: "text", text: String(j.nudge ?? 3) },
                { kind: "text", text: String(n) },
                journeyActor(s)
              )
            }
            db.run("UPDATE journeys SET nudge = ? WHERE token = ?", [n, j.token])
          }
          return json({ ok: true })
        })
      },
    ],
    [
      /^\/api\/journeys\/([A-Za-z0-9]+)$/,
      "DELETE",
      async (_req, m, body, s) => {
        const g = resolveJourney(s, m[1] ?? "")
        if (g instanceof Response) {
          return g
        }
        const { j } = g
        if (String(body.name ?? "") !== j.name) {
          return err(400, "name_mismatch")
        }
        const trips = journeyTrips(j)
        const r = mutateJourney(j.token, () => {
          // journey_history has no FK, so the record survives the journey delete.
          logJourneyChange(
            j.token,
            "dissolved",
            { name: j.name },
            null,
            { kind: "list", items: trips.map((t) => t.name) },
            { kind: "none" },
            journeyActor(s)
          )
          db.run("DELETE FROM journey_merges WHERE journey_token = ?", [j.token])
          db.run("DELETE FROM journey_access WHERE journey_token = ?", [j.token])
          db.run("DELETE FROM journey_trips WHERE journey_token = ?", [j.token])
          db.run("DELETE FROM journeys WHERE token = ?", [j.token])
          return json({ ok: true })
        })
        // journey fan-out pings member trips already; the removed trips are gone
        // from journey_trips, so ping them explicitly too
        for (const t of trips) {
          notifyTrip(t.token)
        }
        return r
      },
    ],
  ]
}
