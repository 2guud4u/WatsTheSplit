import { useState } from "react"
import type { Me } from "../services/api.ts"
import { api, describeError, isApiError } from "../services/api.ts"

/**
 * The account-level Payment Nudge opt-out: one checkbox mutes the whole
 * nudge service (reminders to you + "people still owe you" notices).
 * Rendered in the "You" section of the trip and journey Settings modals,
 * kept apart from the per-Trip/Journey nudge-delay control ("Payment nudges").
 */
export function NudgeOptOut({ account, reloadMe }: { account: Me; reloadMe: () => void }) {
  const [errText, setErrText] = useState("")
  if (!account.user) {
    return null
  }
  return (
    <div className="field">
      <label className="field-label">Email me kind reminders</label>
      <label className="switch-row">
        <input
          type="checkbox"
          checked={!account.user.opt_out_nudge}
          onChange={async (e) => {
            setErrText("")
            try {
              await api.call("PUT /api/me", { opt_out_nudge: !e.target.checked })
              reloadMe()
            } catch (error) {
              if (isApiError(error)) {
                setErrText(describeError(error))
              }
            }
          }}
        />
        <span>after a trip or journey ends</span>
      </label>
      {errText && <p className="error field-error">{errText}</p>}
      <p className="muted">Sent only to your signed-in email; you&apos;ll also hear when someone still owes you.</p>
    </div>
  )
}
