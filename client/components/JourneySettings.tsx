import type { JourneyView as JourneyData, JourneySettingsPatch, Me } from "../services/api.ts"
import { NudgeOptOut } from "./NudgeOptOut.tsx"
import type { PaymentValues } from "./PaymentForm.tsx"
import { PaymentForm, paymentSummary } from "./PaymentForm.tsx"
import {
  datesValue,
  SettingsAfterEnd,
  SettingsCurrency,
  SettingsDates,
  SettingsDelete,
  SettingsName,
} from "./SettingsFields.tsx"
import { SettingsLine, SettingsModal, SettingsRow, SettingsSection } from "./SettingsModal.tsx"

/** Journey settings: rename, per-Trip dates, Wrapped and nudges, and dissolve.
 * Removing trips / merging people lives on the tabs. */
export function JourneySettings({
  data,
  patchSettings,
  setTripDates,
  dissolve,
  savePayment,
  account,
  reloadMe,
  onClose,
}: {
  data: JourneyData
  patchSettings: (p: JourneySettingsPatch) => Promise<void>
  setTripDates: (tripToken: string, start: string | null, end: string | null) => Promise<void>
  dissolve: (name: string) => Promise<unknown>
  savePayment: (p: PaymentValues) => Promise<void>
  /** the signed-in account (email identity), for the nudge opt-out */
  account: Me
  reloadMe: () => void
  onClose: () => void
}) {
  const j = data.journey
  // This session's own members (one per trip). The Payment Method is per Member,
  // so we merge (union) the non-empty fields across them to show one value;
  // saving writes to all of them.
  const myMembers = data.members.filter((m) => data.my_member_ids.includes(m.id))
  const payment = {
    phone: myMembers.find((m) => m.payment?.phone)?.payment?.phone ?? null,
    venmo: myMembers.find((m) => m.payment?.venmo)?.payment?.venmo ?? null,
    cash_app: myMembers.find((m) => m.payment?.cash_app)?.payment?.cash_app ?? null,
  }
  return (
    <SettingsModal title="Journey settings" onClose={onClose}>
      <SettingsSection>
        <SettingsRow label="Name" value={j.name}>
          <SettingsName label="Journey name" name={j.name} onSave={(name) => patchSettings({ name })} />
        </SettingsRow>
        <SettingsCurrency label="Settlement currency" why="Shared by every trip">
          {j.settle_currency}
        </SettingsCurrency>
      </SettingsSection>

      {/* Dates live on the Trip: each row writes through that trip's own Settings
          (same gate as editing it on the trip page). */}
      <SettingsSection title="Trip dates">
        {data.trips.map((t) =>
          t.access === "edit" ? (
            <SettingsRow key={t.token} label={t.name} value={datesValue(t)}>
              <SettingsDates dates={t} onSave={(start, end) => setTripDates(t.token, start, end)} />
            </SettingsRow>
          ) : (
            <SettingsLine key={t.token} label={t.name} sub="Join this trip to set its dates">
              {datesValue(t)}
            </SettingsLine>
          )
        )}
      </SettingsSection>

      <SettingsAfterEnd
        noun="journey"
        dated={data.trips.length > 0 && data.trips.every((t) => t.end_date !== null)}
        wrapped={j.fun_leaderboard}
        canWrap
        nudge={j.nudge}
        canNudge={j.is_creator}
        onSave={patchSettings}
      />

      <SettingsSection title="You">
        {myMembers.length > 0 ? (
          <SettingsRow label="How to pay you" value={paymentSummary(payment)}>
            <PaymentForm autoSave initial={payment} onSaved={reloadMe} onSave={savePayment} />
          </SettingsRow>
        ) : (
          <SettingsLine label="How to pay you">Pick your name first</SettingsLine>
        )}
        <NudgeOptOut account={account} reloadMe={reloadMe} />
      </SettingsSection>

      <SettingsDelete
        label="Dissolve journey"
        name={j.name}
        hint="Ungroups the trips. They keep their own data."
        onConfirm={dissolve}
      />
    </SettingsModal>
  )
}
