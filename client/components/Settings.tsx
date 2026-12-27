import { useState } from "react"
import type { DateRange } from "react-day-picker"
import type { Me, TripView as TripData, TripSettingsPatch } from "../services/api.ts"
import { describeError } from "../services/api.ts"
import { dayISO, flag, fmtDayRange, parseDay } from "../utils/format.ts"
import { Icon } from "./Icon.tsx"
import { NudgeOptOut } from "./NudgeOptOut.tsx"
import { PaymentForm } from "./PaymentForm.tsx"
import { RangePicker } from "./RangePicker.tsx"
import { DangerZone, SettingsModal, SettingsSection } from "./SettingsModal.tsx"

function SettingsDates({
  t,
  actions,
}: {
  t: { start_date: string | null; end_date: string | null }
  actions: { patchSettings: (p: TripSettingsPatch) => Promise<void> }
}) {
  const [range, setRange] = useState<DateRange | undefined>({
    from: t.start_date ? parseDay(t.start_date) : undefined,
    to: t.end_date ? parseDay(t.end_date) : undefined,
  })
  const save = async (r: DateRange | undefined) => {
    await actions.patchSettings({
      start_date: r?.from ? dayISO(r.from) : null,
      end_date: r?.to ? dayISO(r.to) : null,
    })
  }
  return (
    <div>
      <RangePicker value={range} onChange={setRange} onCommit={save} />
      {(range?.from || range?.to) && (
        <div className="clear-row">
          <button
            type="button"
            className="link"
            onClick={async () => {
              setRange(undefined)
              await save(undefined)
            }}
          >
            Clear dates
          </button>
        </div>
      )}
    </div>
  )
}

export function Settings({
  data,
  actions,
  account,
  onSwitch,
  onClose,
  reloadMe,
}: {
  data: TripData
  actions: {
    patchSettings: (p: TripSettingsPatch) => Promise<void>
    addMember: (n: string) => Promise<void>
    removeMember: (id: string) => Promise<void>
    deleteTrip: (n: string) => Promise<void>
    savePayment: (p: { phone: string | null; venmo: string | null; cash_app: string | null }) => Promise<void>
  }
  /** the signed-in account (email identity), for the nudge opt-out */
  account: Me
  onSwitch: (id: string, name: string) => void
  onClose: () => void
  reloadMe: () => void
}) {
  const t = data.trip
  const [pw, setPw] = useState("")
  const [funErr, setFunErr] = useState("")
  const [nudgeErr, setNudgeErr] = useState("")
  const [newMember, setNewMember] = useState("")

  return (
    <SettingsModal onClose={onClose}>
      <SettingsSection title="Trip">
        <div className="field">
          <label className="field-label" htmlFor="trip-settings-name">
            Name
          </label>
          <input
            id="trip-settings-name"
            className="full-width"
            defaultValue={t.name}
            onBlur={async (e) => {
              if (e.target.value !== t.name) {
                await actions.patchSettings({ name: e.target.value })
              }
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">Dates</span>
          <details className="expand">
            <summary>{t.start_date && t.end_date ? fmtDayRange(t.start_date, t.end_date) : "Add dates"}</summary>
            <SettingsDates t={t} actions={actions} />
          </details>
        </div>
      </SettingsSection>

      <SettingsSection title="Money">
        <div className="inline-row">
          <div className="field">
            <span className="field-label">Trip currency</span>
            <div className="locked-field">
              {flag(t.trip_currency)} {t.trip_currency}
            </div>
          </div>
          <div className="field">
            <span className="field-label">Settlement currency</span>
            <div className="locked-field">
              {flag(t.settle_currency)} {t.settle_currency}
            </div>
          </div>
        </div>
        <p className="muted field-tight">Currencies locked at creation</p>
      </SettingsSection>

      <SettingsSection title="Sharing">
        <div className="field">
          <span className="field-label">Trip Wrapped</span>
          {data.is_creator ? (
            <>
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={t.fun_leaderboard}
                  onChange={async (e) => {
                    setFunErr("")
                    try {
                      await actions.patchSettings({ fun_leaderboard: e.target.checked })
                    } catch (error) {
                      setFunErr(describeError(error))
                    }
                  }}
                />
                <span>Show spending highlights and awards</span>
              </label>
              {funErr && <p className="error field-error">{funErr}</p>}
            </>
          ) : (
            <p className="muted">Only the trip owner can change this.</p>
          )}
          <p className="muted">
            Trip Wrapped unlocks at midnight UTC after the end date. Clearing the end date pauses it.
          </p>
        </div>

        <div className="field">
          {!t.nudge_journey_owned && data.is_creator ? (
            <label className="field-label" htmlFor="trip-settings-nudges">
              Payment nudges
            </label>
          ) : (
            <span className="field-label">Payment nudges</span>
          )}
          {t.nudge_journey_owned ? (
            <p className="muted">
              This trip is in a journey — the journey owner controls nudges:{" "}
              {data.journey?.nudge
                ? `kind reminders ${data.journey.nudge} days after ${data.journey.name} ends`
                : "currently off for this journey"}
              .
            </p>
          ) : data.is_creator ? (
            <>
              <select
                id="trip-settings-nudges"
                value={t.nudge}
                onChange={async (e) => {
                  setNudgeErr("")
                  try {
                    await actions.patchSettings({ nudge: Number(e.target.value) })
                  } catch (error) {
                    setNudgeErr(describeError(error))
                  }
                }}
              >
                <option value={0}>Off — never email about open balances</option>
                <option value={3}>Email kind reminders 3 days after the trip ends</option>
                <option value={7}>Email kind reminders 7 days after the trip ends</option>
              </select>
              {nudgeErr && <p className="error field-error">{nudgeErr}</p>}
              <p className="muted">
                Signed-in members who still owe get one digest (who they owe, how much, how to pay), at most 3 nudges.
                Needs an end date.
              </p>
            </>
          ) : (
            <p className="muted">
              {t.nudge === 0 ? "Off" : `Reminders ${t.nudge} days after the trip ends`}. Only the trip owner can change
              this.
            </p>
          )}
        </div>

        <div className="field">
          <label className="field-label" htmlFor="trip-settings-pw">
            Trip password
          </label>
          <div className="inline-row end">
            <input
              id="trip-settings-pw"
              type="password"
              className="full-width"
              value={pw}
              placeholder="New trip password"
              onChange={(e) => setPw(e.target.value)}
            />
            <button
              type="button"
              disabled={!pw}
              onClick={async () => {
                await actions.patchSettings({ password: pw })
                setPw("")
              }}
            >
              Change
            </button>
          </div>
          <p className="muted">
            Every trip keeps a password. Changing it re-prompts every device except signed-in members.
          </p>
        </div>
      </SettingsSection>

      <SettingsSection title="Members">
        <div className="field">
          {data.members.map((m) => (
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
              <span>
                {!m.is_me && !m.linked && (
                  <button type="button" className="link" onClick={() => onSwitch(m.id, m.name)}>
                    This is me
                  </button>
                )}
                {!m.used && !m.is_me && (
                  <button
                    type="button"
                    className="link danger"
                    onClick={async () => {
                      await actions.removeMember(m.id)
                    }}
                  >
                    Remove
                  </button>
                )}
              </span>
            </div>
          ))}
          <div className="inline-row end">
            <input
              className="full-width"
              aria-label="Add a placeholder member"
              value={newMember}
              placeholder="Add a placeholder member"
              onChange={(e) => setNewMember(e.target.value)}
            />
            <button
              type="button"
              disabled={!newMember.trim()}
              onClick={async () => {
                await actions.addMember(newMember.trim())
                setNewMember("")
              }}
            >
              Add
            </button>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="You">
        <div className="field">
          <span className="field-label">How to pay you</span>
          {data.me ? (
            <PaymentForm
              autoSave
              initial={data.me.payment}
              onSaved={() => reloadMe()}
              onSave={(p) => actions.savePayment(p)}
            />
          ) : (
            <p className="muted">Pick your name first, then add how to pay you.</p>
          )}
        </div>
        <NudgeOptOut account={account} reloadMe={reloadMe} />
      </SettingsSection>

      <DangerZone
        trigger="Delete trip…"
        verb="delete"
        name={t.name}
        confirmLabel="Delete trip"
        onConfirm={async (typed) => {
          await actions.deleteTrip(typed)
          location.hash = "#/"
        }}
      />
    </SettingsModal>
  )
}
