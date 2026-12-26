import React from "react"
import { Icon } from "./Icon.tsx"
import { Avatar } from "./OweCard.tsx"

// Clickable chip for picking/claiming a Member. `linked` means the member is
// tied to a signed-in account — rendered as a lock; `disabled` for the
// "can't claim a linked member without signing in" gate. `crown` marks the
// owner of the trip (the person who created it).
export function PickChip({
  name,
  linked,
  crown,
  disabled,
  onClick,
}: {
  name: string
  linked: boolean
  crown?: boolean
  disabled?: boolean
  onClick: () => void
}) {
  return (
    <button type="button" className="member-chip" disabled={disabled} onClick={onClick}>
      <Avatar name={name} />
      {name}
      {linked && <Icon name="lock" label="linked to an account" />}
      {crown && <Icon name="crown" label="trip creator" />}
    </button>
  )
}

// Static chip for "you" — the member(s) this session has claimed.
export function SelfChip({ name, linked, crown }: { name: string; linked: boolean; crown?: boolean }) {
  return (
    <span className="member-chip">
      <Avatar name={name} />
      <b>{name}</b>
      {linked && <Icon name="check" label="linked to your account" />}
      {crown && <Icon name="crown" label="trip creator" />}
    </span>
  )
}
