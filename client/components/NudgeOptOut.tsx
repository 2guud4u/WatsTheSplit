import type { Me } from "../services/api.ts"
import { api } from "../services/api.ts"
import { SettingsSwitch } from "./SettingsFields.tsx"

/**
 * The account-level Payment Nudge opt-out: one switch mutes the whole
 * nudge service (reminders to you + "people still owe you" notices).
 * Rendered in the "You" section of the trip and journey Settings modals,
 * kept apart from the per-Trip/Journey nudge-delay control ("Payment nudges").
 */
export function NudgeOptOut({ account, reloadMe }: { account: Me; reloadMe: () => void }) {
  if (!account.user) {
    return null
  }
  return (
    <SettingsSwitch
      label="Email me nudges"
      sub="When you owe or are owed"
      checked={!account.user.opt_out_nudge}
      onSave={async (on) => {
        await api.call("PUT /api/me", { opt_out_nudge: !on })
        reloadMe()
      }}
    />
  )
}
