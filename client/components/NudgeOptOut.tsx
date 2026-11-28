import { useState } from "react"
import type { Me } from "../services/api.ts"
import { api, describeError, isApiError } from "../services/api.ts"

/**
 * The account-level Payment Nudge switch: one checkbox mutes the whole
 * nudge service (reminders to you + "people still owe you" notices).
 * Rendered inside the trip and journey Settings modals for signed-in users.
 */
export function NudgeOptOut({ account, reloadMe }: { account: Me; reloadMe: () => void }) {
  const [errText, setErrText] = useState("")
  if (!account.user) return null
  return (
    <div className="field">
      <label className="field-label">Payment nudges (your account)</label>
      <label className="member-chip" style={{ cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={!account.user.opt_out_nudge}
          onChange={async (e) => {
            setErrText("")
            try {
              await api.call("PUT /api/me", { opt_out_nudge: !e.target.checked })
              reloadMe()
            } catch (err) {
              if (isApiError(err)) setErrText(describeError(err))
            }
          }}
        />
        Email me kind reminders after a trip or journey ends
      </label>
      {errText && (
        <p className="error" style={{ margin: "6px 0 0" }}>
          {errText}
        </p>
      )}
      <p className="muted">Sent only to your signed-in email; you'll also hear when someone still owes you.</p>
    </div>
  )
}
