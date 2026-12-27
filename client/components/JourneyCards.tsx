import { useState } from "react"
import type { DateRange } from "react-day-picker"
import type {
  JourneyView as JourneyData,
  JourneySettingsPatch,
  JourneyTrip as JTrip,
  Me,
  Transfer,
} from "../services/api.ts"
import { describeError } from "../services/api.ts"
import { dayISO, decimals, flag, fmt, fmtDay, fmtUnits, parseDay } from "../utils/format.ts"
import { PickChip, SelfChip } from "./Chips.tsx"
import { ExpenseListRow } from "./ExpenseListRow.tsx"
import { Modal } from "./Modal.tsx"
import { NudgeOptOut } from "./NudgeOptOut.tsx"
import { OweDetailsModal } from "./OweDetailsModal.tsx"
import { PaymentForm } from "./PaymentForm.tsx"
import { RangePicker } from "./RangePicker.tsx"
import { DangerZone, SettingsModal, SettingsSection } from "./SettingsModal.tsx"
import { showSnack } from "./Snack.tsx"

// Journey Settings "Trip dates": every member trip's range as a row; one shared
// calendar fills the selected trip's range. Dates live on the Trip — each row
// writes through that trip's own Settings (same gate as editing it on the trip page).
function TripDatesSettings({
  trips,
  setTripDates,
}: {
  trips: JTrip[]
  setTripDates: (tripToken: string, start: string | null, end: string | null) => Promise<void>
}) {
  const [openFor, setOpenFor] = useState<string | null>(null)
  const [range, setRange] = useState<DateRange | undefined>()
  const [err, setErr] = useState("")
  const openTrip = trips.find((t) => t.token === openFor) ?? null
  // seed the calendar from the trip's saved dates when switching to it
  const toggle = (t: JTrip) => {
    // view-only (Journey Viewer who hasn't joined this trip): the row still
    // offers the button, but say so in a snack instead of opening the calendar.
    if (t.access !== "edit") {
      showSnack(`You don't have access to ${t.name} — join it to set its dates`, { kind: "error" })
      return
    }
    if (openFor !== t.token) {
      setRange({
        from: t.start_date ? parseDay(t.start_date) : undefined,
        to: t.end_date ? parseDay(t.end_date) : undefined,
      })
    }
    setErr("")
    setOpenFor(openFor === t.token ? null : t.token)
  }
  const save = async (r: DateRange | undefined) => {
    if (!openTrip) {
      return
    }
    try {
      await setTripDates(openTrip.token, r?.from ? dayISO(r.from) : null, r?.to ? dayISO(r.to) : null)
    } catch (error) {
      setErr(describeError(error))
    }
  }
  return (
    <div>
      {trips.map((t) => (
        <div key={t.token} className="list-row">
          <span>{t.name}</span>
          <span className={t.start_date ? "muted" : "warn"}>
            {t.start_date ? `${fmtDay(t.start_date)}${t.end_date ? ` → ${fmtDay(t.end_date)}` : " → …"}` : "No dates"}
          </span>
          <button type="button" className="link" onClick={() => toggle(t)}>
            {openFor === t.token ? "Done" : t.start_date ? "Edit dates" : "Add dates"}
          </button>
        </div>
      ))}
      {openTrip && (
        <div className="field">
          <RangePicker
            value={range}
            onChange={setRange}
            onCommit={(r) => {
              void save(r)
            }}
          />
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
          {err && <p className="error field-error">{err}</p>}
        </div>
      )}
    </div>
  )
}

// The "Trips" tab: every trip in the journey (its members, claim chips,
// + new name) and the add-a-trip picker.
export function TripsTab({
  data,
  cur,
  actions,
  requestClaim,
  openNewName,
  expandedTrips,
  setExpandedTrips,
  addOpen,
  setAddOpen,
  addTrip,
}: {
  data: JourneyData
  cur: string
  actions: { removeTrip: (token: string) => Promise<void> }
  requestClaim: (t: JTrip, input: { member_id: string } | { name: string }, label: string) => void
  openNewName: (t: JTrip) => void
  expandedTrips: Set<string>
  setExpandedTrips: (fn: (prev: Set<string>) => Set<string>) => void
  addOpen: boolean
  setAddOpen: (b: boolean) => void
  addTrip: (token: string) => Promise<void>
}) {
  return (
    <>
      {data.trips.map((t) => (
        <div key={t.token} className="card" style={{ marginBottom: 10 }}>
          <div className="inline-row" style={{ justifyContent: "space-between" }}>
            <h2 style={{ margin: 0 }}>
              <a href={`#/t/${t.token}`}>{t.name}</a>
            </h2>
            <span>
              <span className="muted">
                {t.access === "view" ? "View only" : flag(t.settle_currency ?? "") + " " + t.settle_currency}
              </span>
              {t.access === "edit" && (
                <button
                  type="button"
                  className="link"
                  style={{ marginLeft: 10 }}
                  onClick={() => {
                    if (confirm(`Remove ${t.name} from this journey? The trip itself stays.`)) {
                      void actions.removeTrip(t.token)
                    }
                  }}
                >
                  Remove
                </button>
              )}
            </span>
          </div>
          <div className="inline-row" style={{ flexWrap: "wrap", margin: "8px 0" }}>
            {t.members.map((mm) =>
              data.my_member_ids.includes(mm.id) ? (
                <SelfChip key={mm.id} name={mm.name} linked={mm.linked} />
              ) : (
                <PickChip
                  key={mm.id}
                  name={mm.name}
                  linked={mm.linked}
                  disabled={mm.linked}
                  onClick={() => requestClaim(t, { member_id: mm.id }, mm.name)}
                />
              )
            )}
            <button type="button" className="link" onClick={() => openNewName(t)}>
              + New name
            </button>
          </div>
          {t.expenses.length === 0 && <p className="muted">No expenses yet.</p>}
          {t.expenses.length > 0 &&
            (() => {
              const expanded = expandedTrips.has(t.token)
              const shown = expanded ? t.expenses : t.expenses.slice(0, 5)
              const hidden = t.expenses.length - shown.length
              return (
                <>
                  {shown.map((e) => (
                    <ExpenseListRow
                      key={e.id}
                      expense={e}
                      members={t.members}
                      href={`#/j/${data.journey.token}/t/${t.token}/e/${e.id}`}
                    >
                      {fmt(e.total_minor, e.currency)}
                      {e.unassigned_minor > 0 && !e.over && (
                        <span className="badge badge-unassigned">
                          {" "}
                          {fmt(e.unassigned_minor, e.currency)} unassigned
                        </span>
                      )}
                    </ExpenseListRow>
                  ))}
                  {hidden > 0 && !expanded && (
                    <button
                      type="button"
                      className="link"
                      style={{ marginTop: 6 }}
                      onClick={() => {
                        setExpandedTrips((prev) => new Set(prev).add(t.token))
                      }}
                    >
                      Show all {t.expenses.length} expenses
                    </button>
                  )}
                  {hidden > 0 && expanded && (
                    <button
                      type="button"
                      className="link"
                      style={{ marginTop: 6 }}
                      onClick={() => {
                        setExpandedTrips((prev) => {
                          const n = new Set(prev)
                          n.delete(t.token)
                          return n
                        })
                      }}
                    >
                      Show fewer
                    </button>
                  )}
                </>
              )
            })()}
        </div>
      ))}
      <button type="button" className="link" onClick={() => setAddOpen(!addOpen)}>
        + Add a trip
      </button>
      {addOpen && (
        <div className="card" style={{ marginTop: 8 }}>
          {data.mergeableTrips.length === 0 && <p className="muted">No other trips available.</p>}
          {data.mergeableTrips.map((t) => {
            const ok = t.settle_currency === cur
            return (
              <div key={t.token} className="list-row">
                <span className={ok ? "" : "muted"}>{t.name}</span>
                {ok ? (
                  <button type="button" className="link" onClick={() => addTrip(t.token)}>
                    Add
                  </button>
                ) : (
                  <span className="muted">
                    settles in {t.settle_currency} — journey is {cur}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

// Detail view for a journey owe-card: one tab per trip, showing each trip's
// contribution (expenses + settlements) to the pair's net. The same "math"
// the trip page shows, but per trip — so you can see where each entry comes from.
export function DetailModal({
  transfer,
  currency,
  members,
  journeyToken,
  onClose,
}: {
  transfer: Transfer
  currency: string
  members: { token: string; members: { id: string; name: string }[] }[]
  journeyToken: string
  onClose: () => void
}) {
  const { from, to, parts } = transfer
  const [active, setActive] = useState(parts[0]?.trip_token ?? "")
  const [showRate, setShowRate] = useState(false)
  const activePart = parts.find((p) => p.trip_token === active)
  // Resolve a member id to its name, scanning across the trip's member lists.
  const nameOf = (id: string) => {
    for (const t of members) {
      const m = t.members.find((mm) => mm.id === id)
      if (m) {
        return m.name
      }
    }
    return "?"
  }
  const entries = activePart?.log ?? []
  return (
    <OweDetailsModal
      title={`${from} · ${fmtUnits(transfer.amount, currency)}`}
      currency={currency}
      entries={entries}
      hrefFor={(en) => (activePart ? `#/j/${journeyToken}/t/${activePart.trip_token}/e/${en.expense_id}` : null)}
      labelFor={(en) =>
        en.kind === "settlement"
          ? `${nameOf(en.sign > 0 ? (activePart?.from_member ?? "") : (activePart?.to_member ?? ""))} paid ${nameOf(en.sign > 0 ? (activePart?.to_member ?? "") : (activePart?.from_member ?? ""))}`
          : en.label
      }
      showRate={showRate}
      onShowRate={() => setShowRate(!showRate)}
      footer={
        <div className="math-row math-total">
          <span>= net</span>
          <span className="amt">
            {activePart
              ? `${activePart.against ? `${to} owes ${from}` : `${from} owes ${to}`} ${fmtUnits(activePart.amount, currency)}`
              : ""}
          </span>
        </div>
      }
      tabs={parts.map((p) => ({ key: p.trip_token, label: p.trip_name }))}
      activeTab={active}
      onTab={(k) => {
        setActive(k)
        setShowRate(false)
      }}
      onClose={onClose}
    />
  )
}

// Settle a journey card: tick any trips, then record one Settlement per ticked
// trip for that trip's full debt, in that trip's own direction, between its own
// Members. Real money only moves once, for the net of the ticked trips; recording
// each trip in full is what makes every ticked trip balance exactly zero.
export function MarkPaidModal({
  transfer,
  currency,
  trips,
  settlePart,
  onClose,
  onDone,
}: {
  transfer: Transfer
  currency: string
  trips: JTrip[]
  settlePart: (p: Transfer["parts"][number], minor: number) => Promise<unknown>
  onClose: () => void
  onDone: () => void
}) {
  const { from, to, parts } = transfer // card direction: `from` owes `to` overall
  const [picked, setPicked] = useState<Set<string>>(() => new Set(parts.map((p) => p.trip_token)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const chosen = parts.filter((p) => picked.has(p.trip_token))
  const all = chosen.length === parts.length
  // net in the card's direction; negative means the ticked trips lean the other way
  const net = chosen.reduce((s, p) => s + (p.against ? -p.amount : p.amount), 0)
  const half = 0.5 / 10 ** decimals(currency)
  const label =
    Math.abs(net) < half
      ? "even, no money changes hands"
      : net > 0
        ? `${from} pays ${to} ${fmtUnits(net, currency)}`
        : `${to} pays ${from} ${fmtUnits(-net, currency)}`
  const canEdit = (tt: string) => trips.find((t) => t.token === tt)?.access === "edit"
  const blocked = chosen.filter((p) => !canEdit(p.trip_token))
  const toggle = (tt: string, on: boolean) => {
    const next = new Set(picked)
    if (on) {
      next.add(tt)
    } else {
      next.delete(tt)
    }
    setPicked(next)
  }

  const submit = async () => {
    setBusy(true)
    setError("")
    try {
      for (const p of chosen) {
        const minor = Math.round(p.amount * 10 ** decimals(currency))
        if (minor <= 0) {
          continue
        }
        await settlePart(p, minor)
      }
      onDone()
    } catch (error_) {
      setError(describeError(error_))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={
        <>
          Settle {from} ↔ {to}
        </>
      }
      onClose={onClose}
    >
      <label className="list-row">
        <span>
          <input
            type="checkbox"
            checked={all}
            onChange={(e) => setPicked(new Set(e.target.checked ? parts.map((p) => p.trip_token) : []))}
          />{" "}
          All trips
        </span>
        <b>
          {from} owes {to} {fmtUnits(transfer.amount, currency)}
        </b>
      </label>
      {parts.map((p) => (
        <label key={p.trip_token} className="list-row" style={{ paddingLeft: 22 }}>
          <span>
            <input
              type="checkbox"
              checked={picked.has(p.trip_token)}
              onChange={(e) => toggle(p.trip_token, e.target.checked)}
            />{" "}
            {p.trip_name}
          </span>
          <span className={p.against ? "muted" : ""}>
            {p.against ? `${to} owes ${from}` : `${from} owes ${to}`} {fmtUnits(p.amount, currency)}
          </span>
        </label>
      ))}
      {chosen.some((p) => p.against) && chosen.some((p) => !p.against) && (
        <p className="muted">
          Each ticked trip is recorded in full so it ends at zero; in real life only the net changes hands.
        </p>
      )}
      {blocked.length > 0 && (
        <p className="warn">
          Pick your name in {blocked.map((p) => p.trip_name).join(", ")} first — you can only record payments in trips
          you&apos;ve joined.
        </p>
      )}
      {error && <div className="error">{error}</div>}
      <div className="modal-btns">
        <button type="button" className="link" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          disabled={busy || chosen.length === 0 || blocked.length > 0}
          onClick={submit}
        >
          Record: {label}
        </button>
      </div>
    </Modal>
  )
}

// Journey settings: rename, per-Trip date ranges, the read-only shared
// currency (inherited from the trips), and dissolve. Removing trips / merging
// people lives on the tabs.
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
  savePayment: (p: { phone: string | null; venmo: string | null; cash_app: string | null }) => Promise<void>
  /** the signed-in account (email identity), for the nudge opt-out */
  account: Me
  reloadMe: () => void
  onClose: () => void
}) {
  const j = data.journey
  const [funErr, setFunErr] = useState("")
  const [nudgeErr, setNudgeErr] = useState("")
  // This session's own members (one per trip). The Payment Method is per Member,
  // so we merge (union) the non-empty fields across them to show one value;
  // saving writes to all of them.
  const myMembers = data.members.filter((m) => data.my_member_ids.includes(m.id))
  const initial = {
    phone: myMembers.find((m) => m.payment?.phone)?.payment?.phone ?? null,
    venmo: myMembers.find((m) => m.payment?.venmo)?.payment?.venmo ?? null,
    cash_app: myMembers.find((m) => m.payment?.cash_app)?.payment?.cash_app ?? null,
  }
  return (
    <SettingsModal onClose={onClose}>
      <SettingsSection title="Journey">
        <div className="field">
          <label className="field-label" htmlFor="journey-settings-name">
            Name
          </label>
          <input
            id="journey-settings-name"
            className="full-width"
            defaultValue={j.name}
            onBlur={async (e) => {
              if (e.target.value.trim() && e.target.value !== j.name) {
                await patchSettings({ name: e.target.value.trim() })
              }
            }}
          />
        </div>
        <div className="field">
          <span className="field-label">Trip dates</span>
          <TripDatesSettings trips={data.trips} setTripDates={setTripDates} />
          <p className="muted">Each trip&apos;s own range; pick a trip, then drag or click across the calendar.</p>
        </div>
      </SettingsSection>

      <SettingsSection title="Money">
        <div className="field">
          <span className="field-label">Settlement currency</span>
          <div className="locked-field">
            {flag(j.settle_currency)} {j.settle_currency}
          </div>
          <p className="muted field-tight">Shared by every trip in the journey</p>
        </div>
      </SettingsSection>

      <SettingsSection title="Sharing">
        <div className="field">
          <span className="field-label">Journey Wrapped</span>
          <label className="switch-row">
            <input
              type="checkbox"
              checked={j.fun_leaderboard}
              onChange={async (e) => {
                setFunErr("")
                try {
                  await patchSettings({ fun_leaderboard: e.target.checked })
                } catch (error) {
                  setFunErr(describeError(error))
                }
              }}
            />
            <span>Show spending highlights and awards</span>
          </label>
          <p className="muted">
            Journey Wrapped unlocks at midnight UTC after the latest Trip end date. It pauses if any Trip has no end
            date.
          </p>
          {funErr && <p className="error field-error">{funErr}</p>}
        </div>
        <div className="field">
          {j.is_creator ? (
            <label className="field-label" htmlFor="journey-settings-nudges">
              Payment nudges
            </label>
          ) : (
            <span className="field-label">Payment nudges</span>
          )}
          {j.is_creator ? (
            <>
              <select
                id="journey-settings-nudges"
                value={j.nudge}
                onChange={async (e) => {
                  setNudgeErr("")
                  try {
                    await patchSettings({ nudge: Number(e.target.value) })
                  } catch (error) {
                    setNudgeErr(describeError(error))
                  }
                }}
              >
                <option value={0}>Off — never email about open balances</option>
                <option value={3}>Email kind reminders 3 days after the journey ends</option>
                <option value={7}>Email kind reminders 7 days after the journey ends</option>
              </select>
              {nudgeErr && <p className="error field-error">{nudgeErr}</p>}
              <p className="muted">
                Every member trip needs an end date — nudges wait for the last trip to end. Trips without one pause the
                whole journey until dated.
              </p>
            </>
          ) : (
            <p className="muted">
              {j.nudge === 0 ? "Off" : `Kind reminders ${j.nudge} days after the journey ends`}. Only the journey owner
              can change this.
            </p>
          )}
        </div>
      </SettingsSection>

      <SettingsSection title="You">
        <div className="field">
          <span className="field-label">How to pay you</span>
          {myMembers.length > 0 ? (
            <PaymentForm autoSave initial={initial} onSaved={() => reloadMe()} onSave={(p) => savePayment(p)} />
          ) : (
            <p className="muted">Pick your name first, then add how to pay you.</p>
          )}
        </div>
        <NudgeOptOut account={account} reloadMe={reloadMe} />
      </SettingsSection>

      <DangerZone
        trigger="Dissolve journey…"
        verb="dissolve"
        name={j.name}
        confirmLabel="Dissolve journey"
        hint="Dissolving ungroups the trips — they keep their own data."
        onConfirm={async (typed) => {
          await dissolve(typed)
          location.hash = "#/"
        }}
      />
    </SettingsModal>
  )
}
