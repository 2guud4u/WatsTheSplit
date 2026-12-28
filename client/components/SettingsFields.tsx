import type { ReactNode } from "react"
import { useState } from "react"
import type { DateRange } from "react-day-picker"
import { describeError } from "../services/api.ts"
import { dayISO, fmtDay, fmtDayRange, parseDay } from "../utils/format.ts"
import { Icon } from "./Icon.tsx"
import { RangePicker } from "./RangePicker.tsx"
import { SettingsLine, SettingsRow, SettingsSection } from "./SettingsModal.tsx"
import { showSnack } from "./Snack.tsx"

/** Run one settings save. A failure always surfaces as a snack; pass `done` when
 * the screen wouldn't otherwise show that the save landed. */
export async function saveSetting(work: () => Promise<unknown>, done?: string): Promise<boolean> {
  try {
    await work()
  } catch (error) {
    showSnack(describeError(error), { kind: "error" })
    return false
  }
  if (done) {
    showSnack(done)
  }
  return true
}

// A control that saves on change: show the pick at once, follow the server's
// value when it moves, and fall back to it if the save fails.
function useSetting<T>(saved: T, save: (next: T) => Promise<unknown>) {
  const [value, setValue] = useState(saved)
  const [seen, setSeen] = useState(saved)
  if (seen !== saved) {
    setSeen(saved)
    setValue(saved)
  }
  const change = async (next: T) => {
    setValue(next)
    if (!(await saveSetting(() => save(next)))) {
      setValue(saved)
    }
  }
  return [value, change] as const
}

export function SettingsSwitch({
  label,
  sub,
  checked,
  disabled,
  onSave,
}: {
  label: string
  sub?: string
  checked: boolean
  disabled?: boolean
  onSave: (next: boolean) => Promise<unknown>
}) {
  const [on, change] = useSetting(checked, onSave)
  return (
    <SettingsLine label={label} sub={sub} control>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        onChange={(e) => void change(e.target.checked)}
      />
    </SettingsLine>
  )
}

/** Rename in place: saves on blur or Enter; an emptied name goes back to the saved one. */
export function SettingsName({
  label,
  name,
  onSave,
}: {
  label: string
  name: string
  onSave: (name: string) => Promise<unknown>
}) {
  const [draft, setDraft] = useState(name)
  const commit = async () => {
    const next = draft.trim()
    if (!next || next === name) {
      setDraft(name)
      return
    }
    if (!(await saveSetting(() => onSave(next), "Renamed"))) {
      setDraft(name)
    }
  }
  return (
    <input
      autoFocus
      aria-label={label}
      className="full-width"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur()
        }
      }}
      onBlur={() => void commit()}
    />
  )
}

type Dates = { start_date: string | null; end_date: string | null }

/** A Trip's dates as a row value. */
export function datesValue({ start_date: start, end_date: end }: Dates): string {
  if (!start) {
    return "Not set"
  }
  return end ? fmtDayRange(start, end) : `From ${fmtDay(start)}`
}

export function SettingsDates({
  dates,
  onSave,
}: {
  dates: Dates
  onSave: (start: string | null, end: string | null) => Promise<unknown>
}) {
  const saved = {
    from: dates.start_date ? parseDay(dates.start_date) : undefined,
    to: dates.end_date ? parseDay(dates.end_date) : undefined,
  }
  const [range, setRange] = useState<DateRange | undefined>(saved)
  const save = async (r: DateRange | undefined) => {
    setRange(r)
    if (!(await saveSetting(() => onSave(r?.from ? dayISO(r.from) : null, r?.to ? dayISO(r.to) : null)))) {
      setRange(saved)
    }
  }
  return (
    <>
      <RangePicker value={range} onChange={setRange} onCommit={(r) => void save(r)} />
      {range?.from && (
        <div className="inline-row end">
          <button type="button" className="link" onClick={() => void save(undefined)}>
            Clear dates
          </button>
        </div>
      )}
    </>
  )
}

/** A currency nobody can change here; `why` is the lock's spoken name. */
export function SettingsCurrency({ label, why, children }: { label: string; why: string; children: ReactNode }) {
  return (
    <SettingsLine label={label}>
      {children} <Icon name="lock" label={why} />
    </SettingsLine>
  )
}

const NUDGE_DELAYS = [
  [0, "Off"],
  [3, "3 days after"],
  [7, "7 days after"],
] as const

function NudgeSelect({
  nudge,
  dated,
  onSave,
}: {
  nudge: number
  dated: boolean
  onSave: (n: number) => Promise<unknown>
}) {
  const [value, change] = useSetting(nudge, onSave)
  return (
    <select value={value} onChange={(e) => void change(Number(e.target.value))}>
      {NUDGE_DELAYS.map(([days, text]) => (
        <option key={days} value={days} disabled={days > 0 && !dated}>
          {text}
        </option>
      ))}
    </select>
  )
}

/** What happens once the Trip or Journey is over: Wrapped and Payment Nudges.
 * Both need an end date; whoever can't change one still sees its value. */
export function SettingsAfterEnd({
  noun,
  dated,
  wrapped,
  canWrap,
  nudge,
  canNudge,
  nudgeSource,
  onSave,
}: {
  noun: "trip" | "journey"
  /** every end date these wait for is set */
  dated: boolean
  wrapped: boolean
  canWrap: boolean
  nudge: number
  canNudge: boolean
  /** where the nudge delay is set, when it isn't here */
  nudgeSource?: ReactNode
  onSave: (patch: { fun_leaderboard?: boolean; nudge?: number }) => Promise<unknown>
}) {
  const wrappedLabel = noun === "trip" ? "Trip Wrapped" : "Journey Wrapped"
  const wrappedSub = "Highlights and awards"
  const nudgeSub = nudgeSource ?? "Emails members who owe"
  const ownerOnly = [!canWrap && wrappedLabel, !canNudge && !nudgeSource && "payment nudges"].filter(Boolean)
  const note = [
    !dated && (noun === "trip" ? "Needs an end date." : "Needs an end date on every trip."),
    ownerOnly.length > 0 && `Only the ${noun} owner can change ${ownerOnly.join(" and ")}.`,
  ]
    .filter(Boolean)
    .join(" ")
  return (
    <SettingsSection title={`After the ${noun}`} note={note}>
      {canWrap ? (
        <SettingsSwitch
          label={wrappedLabel}
          sub={wrappedSub}
          checked={wrapped}
          disabled={!dated && !wrapped}
          onSave={(on) => onSave({ fun_leaderboard: on })}
        />
      ) : (
        <SettingsLine label={wrappedLabel} sub={wrappedSub}>
          {wrapped ? "On" : "Off"}
        </SettingsLine>
      )}
      <SettingsLine label="Payment nudges" sub={nudgeSub} control={canNudge}>
        {canNudge ? (
          <NudgeSelect nudge={nudge} dated={dated} onSave={(n) => onSave({ nudge: n })} />
        ) : (
          NUDGE_DELAYS.find(([days]) => days === nudge)?.[1]
        )}
      </SettingsLine>
    </SettingsSection>
  )
}

/** The destructive last row: opens to its consequence and a type-the-name confirmation. */
export function SettingsDelete({
  label,
  name,
  hint,
  onConfirm,
}: {
  label: string
  name: string
  hint: string
  onConfirm: (typed: string) => Promise<unknown>
}) {
  return (
    <SettingsSection>
      <SettingsRow label={label} danger>
        <DeleteConfirm label={label} name={name} hint={hint} onConfirm={onConfirm} />
      </SettingsRow>
    </SettingsSection>
  )
}

function DeleteConfirm({
  label,
  name,
  hint,
  onConfirm,
}: {
  label: string
  name: string
  hint: string
  onConfirm: (typed: string) => Promise<unknown>
}) {
  const [typed, setTyped] = useState("")
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault()
        if (await saveSetting(() => onConfirm(typed))) {
          location.hash = "#/"
        }
      }}
    >
      <p className="muted">{hint}</p>
      <label>
        <span className="field-label">Type “{name}” to confirm</span>
        <input className="full-width" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      </label>
      <div className="inline-row end">
        <button type="submit" className="danger" disabled={typed !== name}>
          {label}
        </button>
      </div>
    </form>
  )
}
