import { db, stmt } from "./db.ts"
import type { Member } from "./types.ts"

// A linked member's Payment Method is their account's (shared across all trips).
const paymentOf = (email: string): { phone: string | null; venmo: string | null; cash_app: string | null } => {
  const u = stmt<{ phone: string | null; venmo: string | null; cash_app: string | null }, [string]>(
    "SELECT phone, venmo, cash_app FROM users WHERE email = ?"
  ).get(email)
  return { phone: u?.phone ?? null, venmo: u?.venmo ?? null, cash_app: u?.cash_app ?? null }
}

// An unlinked member's Payment Method is stored on their own row (per trip).
// null if the member has no payment info (so the card shows nothing).
const memberPayment = (m: Member): { phone: string | null; venmo: string | null; cash_app: string | null } | null => {
  const phone = m.phone ?? null,
    venmo = m.venmo ?? null,
    cash_app = m.cash_app ?? null
  if (!phone && !venmo && !cash_app) {
    return null
  }
  return { phone, venmo, cash_app }
}

// A member's Payment Method: linked → account's (shared); unlinked → their row's.
export const paymentOfMember = (
  m: Member
): { phone: string | null; venmo: string | null; cash_app: string | null } | null =>
  m.user_sub ? paymentOf(m.user_sub) : memberPayment(m)

export const memberIsUsed = (tripToken: string, memberId: string): boolean => {
  const checks: [string, string[]][] = [
    ["SELECT COUNT(*) n FROM expenses WHERE trip_token = ? AND payer_member_id = ?", [tripToken, memberId]],
    [
      `SELECT COUNT(*) n FROM expense_participants p JOIN expenses e ON e.id = p.expense_id
    WHERE e.trip_token = ? AND p.member_id = ?`,
      [tripToken, memberId],
    ],
    [
      `SELECT COUNT(*) n FROM item_sharers s JOIN items i ON i.id = s.item_id
    JOIN expenses e ON e.id = i.expense_id WHERE e.trip_token = ? AND s.member_id = ?`,
      [tripToken, memberId],
    ],
    [
      "SELECT COUNT(*) n FROM settlements WHERE trip_token = ? AND (from_member = ? OR to_member = ?)",
      [tripToken, memberId, memberId],
    ],
  ]
  return checks.some(([sql, args]) => db.query<{ n: number }, string[]>(sql).get(...args)!.n > 0)
}

// Case-insensitive name check within a trip.
export const nameTaken = (tripToken: string, name: string, excludeId?: string): boolean => {
  return !!db
    .query<{ id: string }, [string, string]>("SELECT id FROM members WHERE trip_token = ? AND name = ? COLLATE NOCASE")
    .all(tripToken, name)
    .some((m) => m.id !== excludeId)
}
