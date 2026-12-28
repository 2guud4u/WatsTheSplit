import { useState } from "react"
import type { Me, TripView as TripData, TripMember, TripSettingsPatch } from "../services/api.ts"
import { Icon } from "./Icon.tsx"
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
  saveSetting,
} from "./SettingsFields.tsx"
import { SettingsModal, SettingsRow, SettingsSection } from "./SettingsModal.tsx"

function MembersEditor({
  members,
  addMember,
  removeMember,
}: {
  members: TripMember[]
  addMember: (n: string) => Promise<void>
  removeMember: (id: string) => Promise<void>
}) {
  const [name, setName] = useState("")
  return (
    <>
      {members.map((m) => (
        <div key={m.id} className="list-row">
          <span>
            {m.name}{" "}
            {m.linked && (
              <span className="pill">
                <Icon name="lock" /> linked
              </span>
            )}{" "}
            {m.is_me && <span className="pill">(you)</span>}
          </span>
          {!m.used && !m.is_me && (
            <button
              type="button"
              className="link danger"
              aria-label={`Remove ${m.name}`}
              onClick={() => void saveSetting(() => removeMember(m.id))}
            >
              Remove
            </button>
          )}
        </div>
      ))}
      <form
        className="inline-row"
        onSubmit={async (e) => {
          e.preventDefault()
          if (await saveSetting(() => addMember(name.trim()))) {
            setName("")
          }
        }}
      >
        <input
          className="full-width"
          aria-label="Name of the member to add"
          value={name}
          placeholder="Add someone by name"
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>
    </>
  )
}

function PasswordEditor({ onSave }: { onSave: (password: string) => Promise<void> }) {
  const [pw, setPw] = useState("")
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (await saveSetting(() => onSave(pw), "Trip password changed")) {
          setPw("")
        }
      }}
    >
      <div className="inline-row">
        <input
          autoFocus
          type="password"
          autoComplete="new-password"
          aria-label="New trip password"
          className="full-width"
          value={pw}
          placeholder="New password"
          onChange={(e) => setPw(e.target.value)}
        />
        <button type="submit" disabled={!pw}>
          Change
        </button>
      </div>
      <p className="muted">Everyone who isn&apos;t signed in will have to enter the new one.</p>
    </form>
  )
}

export function Settings({
  data,
  actions,
  account,
  onClose,
  reloadMe,
}: {
  data: TripData
  actions: {
    patchSettings: (p: TripSettingsPatch) => Promise<void>
    addMember: (n: string) => Promise<void>
    removeMember: (id: string) => Promise<void>
    deleteTrip: (n: string) => Promise<void>
    savePayment: (p: PaymentValues) => Promise<void>
  }
  /** the signed-in account (email identity), for the nudge opt-out */
  account: Me
  onClose: () => void
  reloadMe: () => void
}) {
  const { trip: t, journey } = data
  // while the Trip is in a Journey, the Journey's delay governs (ADR-0001)
  const nudgeJourney = t.nudge_journey_owned ? journey : null

  return (
    <SettingsModal title="Trip settings" onClose={onClose}>
      <SettingsSection>
        <SettingsRow label="Name" value={t.name}>
          <SettingsName label="Trip name" name={t.name} onSave={(name) => actions.patchSettings({ name })} />
        </SettingsRow>
        <SettingsRow label="Dates" value={datesValue(t)}>
          <SettingsDates dates={t} onSave={(start_date, end_date) => actions.patchSettings({ start_date, end_date })} />
        </SettingsRow>
        <SettingsRow label="Members" value={data.members.length}>
          <MembersEditor members={data.members} addMember={actions.addMember} removeMember={actions.removeMember} />
        </SettingsRow>
        <SettingsRow label="Password" value="Change">
          <PasswordEditor onSave={(password) => actions.patchSettings({ password })} />
        </SettingsRow>
        <SettingsCurrency label="Currency" why="Locked at creation">
          {t.trip_currency === t.settle_currency
            ? t.settle_currency
            : `${t.trip_currency}, settles in ${t.settle_currency}`}
        </SettingsCurrency>
      </SettingsSection>

      <SettingsAfterEnd
        noun="trip"
        dated={t.end_date !== null}
        wrapped={t.fun_leaderboard}
        canWrap={data.is_creator}
        nudge={nudgeJourney ? nudgeJourney.nudge : t.nudge}
        canNudge={data.is_creator && !nudgeJourney}
        nudgeSource={
          nudgeJourney && (
            <>
              Set in <a href={`#/j/${nudgeJourney.token}`}>{nudgeJourney.name}</a>
            </>
          )
        }
        onSave={actions.patchSettings}
      />

      <SettingsSection title="You">
        {data.me && (
          <SettingsRow label="How to pay you" value={paymentSummary(data.me.payment)}>
            <PaymentForm autoSave initial={data.me.payment} onSaved={reloadMe} onSave={actions.savePayment} />
          </SettingsRow>
        )}
        <NudgeOptOut account={account} reloadMe={reloadMe} />
      </SettingsSection>

      <SettingsDelete
        label="Delete trip"
        name={t.name}
        hint="Deletes every expense and payment, for everyone. This can't be undone."
        onConfirm={actions.deleteTrip}
      />
    </SettingsModal>
  )
}
