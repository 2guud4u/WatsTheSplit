import React from "react"
import type { PaymentMethod } from "../../shared/wire.ts"
import { fmtUnits } from "../utils/format.ts"
import { Icon } from "./Icon.tsx"

const AVATAR_COLORS = ["var(--pie-1)", "var(--pie-2)", "var(--pie-3)", "var(--pie-4)", "var(--pie-5)", "var(--pie-6)"]
export function Avatar({ name }: { name: string }) {
  let h = 0
  for (const c of name) {
    h = (h * 31 + c.charCodeAt(0)) >>> 0
  }
  return (
    <span className="owe-avatar" style={{ background: AVATAR_COLORS[h % AVATAR_COLORS.length] }}>
      {/* /u matches a whole code point, so an emoji name keeps its emoji */}
      {/./u.exec(name.trim())?.[0].toUpperCase() ?? "?"}
    </span>
  )
}

export function memberName(members: { id: string; name: string }[], id: string) {
  return members.find((m) => m.id === id)?.name ?? "?"
}

// "How to pay" line for a payee's Payment Method: compact, one row,
// the thing you need to see to send the Settlement.
export function paymentLine(p: PaymentMethod | null | undefined): string | null {
  const bits: string[] = []
  if (p?.phone) {
    bits.push(`Text ${p.phone}`)
  }
  if (p?.venmo) {
    bits.push(`Venmo ${p.venmo}`)
  }
  if (p?.cash_app) {
    bits.push(`Cash App ${p.cash_app}`)
  }
  return bits.length ? bits.join(" · ") : null
}

// One owe-card row: avatar + name + signed amount, optional confirm/details.
// Trips wire onConfirm to settlements; journeys pass nothing (settle in trips).
export function OweCard({
  name,
  amount,
  currency,
  dir,
  onConfirm,
  onDetails,
  payment,
}: {
  name: string
  amount: number
  currency: string
  dir: "in" | "out"
  onConfirm?: () => void
  onDetails?: () => void
  payment?: PaymentMethod | null
}) {
  const pl = paymentLine(payment)
  return (
    <div className="owe-card">
      <Avatar name={name} />
      <span className="owe-info">
        <b>{name}</b>
        {pl && <span className="muted">{pl}</span>}
      </span>
      <span className={`amt ${dir === "in" ? "net-pos" : "net-neg"}`}>{fmtUnits(amount, currency)}</span>
      {(onConfirm || onDetails) && (
        <span className="owe-actions">
          {onDetails && (
            <button type="button" className="link" onClick={onDetails}>
              Details
            </button>
          )}
          {onConfirm && (
            <button type="button" onClick={onConfirm}>
              <Icon name="check" /> Mark paid
            </button>
          )}
        </span>
      )}
    </div>
  )
}
