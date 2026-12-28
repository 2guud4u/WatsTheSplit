import type React from "react"
import { useId, useRef, useState } from "react"
import { describeError } from "../services/api.ts"
import { Modal } from "./Modal.tsx"
import { showSnack } from "./Snack.tsx"

// The "How to pay you?" form: three optional slots (phone, Venmo, Cash App).
// Purely controlled — the caller decides where the save lands (account or
// member row) via `onSave`. `initial` is used for pre-fill (Settings, or the
// prompt if already set).

export type PaymentValues = { phone: string | null; venmo: string | null; cash_app: string | null }

export function PaymentForm({
  initial,
  onSaved,
  onSave,
  saveLabel = "Save",
  extraAction,
  autoSave,
}: {
  initial?: PaymentValues | null
  onSaved?: () => void
  onSave: (p: PaymentValues) => Promise<void>
  saveLabel?: string
  /** optional sibling rendered beside the Save button, same flush (e.g. "Skip") */
  extraAction?: React.ReactNode
  /** Settings: fields save on blur (like the Name field) — no Save button */
  autoSave?: boolean
}) {
  const idBase = useId()
  const [phone, setPhone] = useState(initial?.phone ?? "")
  const [venmo, setVenmo] = useState(initial?.venmo ?? "")
  const [cash_app, setCashApp] = useState(initial?.cash_app ?? "")
  const [busy, setBusy] = useState(false)

  const save = async (): Promise<boolean> => {
    let ok = false
    setBusy(true)
    try {
      const p = {
        phone: phone.trim() || null,
        venmo: venmo.trim() || null,
        cash_app: cash_app.trim() || null,
      }
      await onSave(p)
      ok = true
      showSnack("How to pay you saved")
      onSaved?.()
    } catch (error) {
      showSnack(describeError(error), { kind: "error" })
    }
    setBusy(false)
    return ok
  }

  // blur-save fires only on a real edit since the last save, so tabbing
  // through fields (or the parent's initial still being stale) never re-sends.
  const saved = useRef({
    phone: initial?.phone ?? "",
    venmo: initial?.venmo ?? "",
    cash_app: initial?.cash_app ?? "",
  })
  const blurSave = async () => {
    if (!autoSave || busy) {
      return
    }
    const p = { phone: phone.trim(), venmo: venmo.trim(), cash_app: cash_app.trim() }
    if (p.phone === saved.current.phone && p.venmo === saved.current.venmo && p.cash_app === saved.current.cash_app) {
      return
    }
    const prev = saved.current
    saved.current = p
    // a failed save is still unsaved: the next blur tries again
    if (!(await save())) {
      saved.current = prev
    }
  }

  return (
    <div>
      <div className="field">
        <label className="field-label" htmlFor={`${idBase}-phone`}>
          Phone (SMS / text)
        </label>
        <input
          id={`${idBase}-phone`}
          type="tel"
          className="full-width"
          value={phone}
          placeholder="555-0100"
          onChange={(e) => setPhone(e.target.value)}
          onBlur={blurSave}
        />
      </div>
      <div className="field">
        <label className="field-label" htmlFor={`${idBase}-venmo`}>
          Venmo
        </label>
        <input
          id={`${idBase}-venmo`}
          className="full-width"
          value={venmo}
          placeholder="@you"
          onChange={(e) => setVenmo(e.target.value)}
          onBlur={blurSave}
        />
      </div>
      <div className="field">
        <label className="field-label" htmlFor={`${idBase}-cash`}>
          Cash App
        </label>
        <input
          id={`${idBase}-cash`}
          className="full-width"
          value={cash_app}
          placeholder="$you or 555-0100"
          onChange={(e) => setCashApp(e.target.value)}
          onBlur={blurSave}
        />
      </div>
      {!autoSave && (
        <div className="modal-btns">
          {extraAction}
          <button type="button" className="primary" disabled={busy} onClick={save}>
            {busy ? "…" : saveLabel}
          </button>
        </div>
      )}
    </div>
  )
}

// Modal wrapper for the "How to pay you?" prompt. Save closes it via
// onSaved (the caller's close handler).
export function PaymentPromptModal({
  initial,
  onClose,
  onSaved,
  onSave,
}: {
  initial?: PaymentValues | null
  onClose: () => void
  onSaved?: () => void
  onSave: (p: PaymentValues) => Promise<void>
}) {
  return (
    <Modal title="How to pay you?" onClose={onClose}>
      <p className="muted">
        Others in the trip use this to send you their balance. Leave blank to skip — you can add it later in Settings.
      </p>
      <PaymentForm
        initial={initial}
        onSaved={onSaved}
        onSave={onSave}
        extraAction={
          <button type="button" className="link" onClick={onClose}>
            Skip
          </button>
        }
      />
    </Modal>
  )
}

// Global "seen" flag, shared by the join prompt and end-of-trip prompt.
// Once dismissed, the prompt never shows again for this user.
const SEEN_KEY = "wts_payment_prompt_seen"
export function paymentPromptSeen(): boolean {
  return localStorage.getItem(SEEN_KEY) === "1"
}
export function markPaymentPromptSeen(): void {
  localStorage.setItem(SEEN_KEY, "1")
}

/** Which ways to pay are filled in, as a settings row value. */
export function paymentSummary(p: PaymentValues | null): string {
  const set = [p?.phone && "Phone", p?.venmo && "Venmo", p?.cash_app && "Cash App"].filter(Boolean)
  return set.length > 0 ? set.join(", ") : "Not set"
}

export function paymentHasInfo(
  p: { phone: string | null; venmo: string | null; cash_app: string | null } | null | undefined
): boolean {
  if (!p) {
    return false
  }
  return !!(p.phone || p.venmo || p.cash_app)
}
