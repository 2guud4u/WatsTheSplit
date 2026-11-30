import type { ReactNode } from "react"
import type { ExpenseSum } from "../../shared/wire.ts"
import { Avatar } from "./OweCard.tsx"

const MAX_AVATARS = 3

/** An expense name and amount with its involved members and recorded date below. */
export function ExpenseListRow({
  expense,
  members,
  href,
  label,
  children,
}: {
  expense: ExpenseSum
  members: { id: string; name: string }[]
  href: string
  label?: string
  children: ReactNode
}) {
  const involved = members.filter((m) => m.id === expense.payer_member_id || expense.participant_ids.includes(m.id))
  const names = involved.map((m) => m.name)
  const hiddenCount = involved.length - MAX_AVATARS

  return (
    <div className="list-row expense-list-row">
      <a href={href}>{label ?? expense.name}</a>
      <span className="expense-list-amount">{children}</span>
      <div
        className="expense-list-members"
        role="img"
        aria-label={names.length ? `Involved: ${names.join(", ")}` : "No members involved"}
      >
        {involved.slice(0, MAX_AVATARS).map((m) => (
          <span key={m.id} title={m.name}>
            <Avatar name={m.name} />
          </span>
        ))}
        {hiddenCount > 0 && (
          <span className="expense-list-more" title={names.slice(MAX_AVATARS).join(", ")}>
            +{hiddenCount}
          </span>
        )}
      </div>
      <time className="expense-date" dateTime={expense.recorded_at}>
        {new Date(expense.recorded_at).toLocaleDateString()}
      </time>
    </div>
  )
}
