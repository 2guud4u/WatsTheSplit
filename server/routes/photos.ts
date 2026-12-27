// Photo routes: upload + read + delete expense photos.

import { resolveTrip } from "../access.ts"
import { readBodyWithLimit } from "../body.ts"
import { db } from "../db.ts"
import { edited, logChange, mutateTrip } from "../mutate.ts"
import type { Route, RouteCtx } from "../routes.ts"

// The declared content-type is attacker-chosen, so trust only the magic bytes:
// a stored SVG or HTML file served from the app's own origin would run script
// against every trip member who views the expense. Returns the real MIME or
// null when the bytes are not one of the accepted raster formats.
const sniffImage = (b: Uint8Array): string | null => {
  const at = (o: number, ...sig: number[]) => sig.every((v, i) => b[o + i] === v)
  if (b.byteLength >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return "image/png"
  }
  if (b.byteLength >= 3 && at(0, 0xff, 0xd8, 0xff)) {
    return "image/jpeg"
  }
  if (b.byteLength >= 6 && (at(0, 0x47, 0x49, 0x46, 0x38, 0x37, 0x61) || at(0, 0x47, 0x49, 0x46, 0x38, 0x39, 0x61))) {
    return "image/gif"
  }
  if (b.byteLength >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) {
    return "image/webp"
  }
  return null
}

export function routes(ctx: RouteCtx): Route[] {
  const { json, err, now, qExpense, qPhoto } = ctx
  return [
    [
      /^\/api\/expenses\/([A-Za-z0-9-]+)\/photos$/,
      "POST",
      async (req, m, body, s) => {
        const e = qExpense.get(m[1] ?? "")
        if (!e) {
          return err(404, "expense_not_found")
        }
        const o = resolveTrip(s, { expense: e.id }, "edit")
        if (o instanceof Response) {
          return o
        }
        const me = o.me
        const declared = req.headers.get("content-type") ?? "application/octet-stream"
        if (!declared.startsWith("image/")) {
          return err(400, "not_image")
        }
        const buf = await readBodyWithLimit(req, 10 * 1024 * 1024)
        if (buf === null) {
          return err(413, "too_large")
        }
        if (buf.byteLength === 0) {
          return err(400, "empty")
        }
        // store the sniffed type, never the declared one (SVG/XHTML masquerades
        // as image/* in the header; the bytes decide)
        const mime = sniffImage(buf)
        if (!mime) {
          return err(400, "not_image")
        }
        const id = crypto.randomUUID()
        return mutateTrip(o.trip.token, () => {
          db.run("INSERT INTO expense_photos (id, expense_id, mime, data, created_at) VALUES (?,?,?,?,?)", [
            id,
            e.id,
            mime,
            buf,
            now(),
          ])
          const entity = { type: "expense" as const, id: e.id, name: e.name }
          logChange(o.trip.token, entity, "changed", "photos", null, { kind: "text", text: id }, me?.name ?? null)
          edited(e, me?.name ?? null)
          return json({ id })
        })
      },
    ],
    // Viewers can read photos: they already see the expense payload that lists them.
    [
      /^\/api\/photos\/([A-Za-z0-9-]+)$/,
      "GET",
      async (_req, m, _body, s) => {
        const p = qPhoto.get(m[1] ?? "")
        if (!p) {
          return err(404, "photo_not_found")
        }
        const o = resolveTrip(s, { expense: p.expense_id }, "view")
        if (o instanceof Response) {
          return o
        }
        return new Response(Buffer.from(p.data), {
          headers: {
            "content-type": p.mime,
            "cache-control": "private, max-age=3600",
            // stored bytes are public-facing content: never let the browser
            // re-sniff them into an active type
            "x-content-type-options": "nosniff",
            "content-security-policy": "default-src 'none'; img-src 'self'",
          },
        })
      },
    ],
    [
      /^\/api\/photos\/([A-Za-z0-9-]+)$/,
      "DELETE",
      async (_req, m, _body, s) => {
        const o = resolveTrip(s, { photo: m[1] ?? "" }, "edit")
        if (o instanceof Response) {
          return o
        }
        const p = qPhoto.get(m[1] ?? "")!
        const e = qExpense.get(p.expense_id)!
        return mutateTrip(o.trip.token, () => {
          db.run("DELETE FROM expense_photos WHERE id = ?", [p.id])
          const entity = { type: "expense" as const, id: e.id, name: e.name }
          logChange(o.trip.token, entity, "changed", "photos", { kind: "text", text: p.id }, null, o.me?.name ?? null)
          edited(e, o.me?.name ?? null)
          return json({ ok: true })
        })
      },
    ],
  ]
}
