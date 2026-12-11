// Settlement routes: create + delete.

import { resolveTrip } from "../access.ts"
import { minorUnits } from "../currencies.ts"
import { db } from "../db.ts"
import { logChange, mutateTrip } from "../mutate.ts"
import type { Route, RouteCtx } from "../routes.ts"

export function routes(ctx: RouteCtx): Route[] {
  const { json, err, now, qMember } = ctx
  return [
    [
      /^\/api\/trips\/([A-Za-z0-9]+)\/settlements$/,
      "POST",
      async (_req, m, body, s) => {
        const g = resolveTrip(s, { trip: m[1] ?? "" }, "edit")
        if (g instanceof Response) {
          return g
        }
        const { trip: t, me } = g
        const from = qMember.get(String(body.from_member ?? ""))
        const to = qMember.get(String(body.to_member ?? ""))
        if (!from || !to || from.trip_token !== t.token || to.trip_token !== t.token || from.id === to.id) {
          return err(400, "bad_members")
        }
        const amount = minorUnits(body.amount_minor)
        if (amount === null || amount <= 0) {
          return err(400, "bad_amount")
        }
        const id = crypto.randomUUID()
        const sName = `${from.name} paid ${to.name}`
        return mutateTrip(t.token, () => {
          db.run(
            "INSERT INTO settlements (id, trip_token, from_member, to_member, amount_minor, created_at, created_by) VALUES (?,?,?,?,?,?,?)",
            [id, t.token, from.id, to.id, amount, now(), me?.name ?? null]
          )
          logChange(
            t.token,
            { type: "settlement", id, name: sName },
            "created",
            null,
            null,
            { kind: "amount", amount_minor: amount, currency: t.settle_currency },
            me?.name ?? null
          )
          return json({ id })
        })
      },
    ],
    [
      /^\/api\/settlements\/([A-Za-z0-9-]+)$/,
      "DELETE",
      async (_req, m, _body, s) => {
        const o = resolveTrip(s, { settlement: m[1] ?? "" }, "edit")
        if (o instanceof Response) {
          return o
        }
        const st = db
          .query<{ id: string; from_member: string; to_member: string; amount_minor: number }, [string]>(
            "SELECT id, from_member, to_member, amount_minor FROM settlements WHERE id = ?"
          )
          .get(m[1] ?? "")!
        const from = qMember.get(st.from_member)
        const to = qMember.get(st.to_member)
        const sName = `${from?.name ?? "?"} paid ${to?.name ?? "?"}`
        return mutateTrip(o.trip.token, () => {
          db.run("DELETE FROM settlements WHERE id = ?", [m[1] ?? ""])
          logChange(
            o.trip.token,
            { type: "settlement", id: st.id, name: sName },
            "deleted",
            null,
            { kind: "amount", amount_minor: st.amount_minor, currency: o.trip.settle_currency },
            null,
            o.me?.name ?? null
          )
          return json({ ok: true })
        })
      },
    ],
  ]
}
