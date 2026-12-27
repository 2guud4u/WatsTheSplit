import { useCallback, useEffect, useRef, useState } from "react"
import type { HistoryEntry, JourneyHistoryEntry } from "../../shared/wire.ts"
import { useTripEvents } from "../hooks/useTripEvents.ts"
import { api, describeError } from "../services/api.ts"
import { historyEntrySentence } from "../utils/format.ts"

type Props = { trip: string } | { journey: string; trips: { token: string }[] }

/** Fetch History while its tab is open. Journey changes arrive on the member Trips' streams. */
export function HistoryCard(props: Props) {
  const isTrip = "trip" in props
  const token = isTrip ? props.trip : props.journey
  const [entries, setEntries] = useState<(HistoryEntry | JourneyHistoryEntry)[]>([])
  const [notice, setNotice] = useState("Loading history…")
  const latest = useRef(0)

  const load = useCallback(async () => {
    // A mutation echo and a trip event can overlap; an older read must not undo a newer one.
    const request = ++latest.current
    try {
      const { history } = isTrip
        ? await api.call("GET /api/trips/:trip/history", { trip: token })
        : await api.call("GET /api/journeys/:journey/history", { journey: token })
      if (request !== latest.current) {
        return
      }
      setEntries(history)
      setNotice(history.length ? "" : isTrip ? "No changes recorded yet." : "No journey changes recorded yet.")
    } catch (error) {
      if (request === latest.current) {
        setNotice(describeError(error))
      }
    }
  }, [isTrip, token])

  useEffect(() => {
    void load()
    // bumping the counter on teardown drops any read still in flight
    const counter = latest
    return () => {
      counter.current++
    }
  }, [load])
  useTripEvents(isTrip ? [token] : props.trips.map((t) => t.token), load)

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{isTrip ? "Every change, newest first" : "Every journey change, newest first"}</h2>
      {!isTrip && (
        <p className="muted">
          Merges, unmerges, trip additions and removals, renames and Wrapped changes — with who did them.
        </p>
      )}
      {notice && <p className="muted">{notice}</p>}
      {entries.map((entry) => (
        <div key={entry.id} className="list-row" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0 }}>{historyEntrySentence(entry)}</div>
          <span className="muted" style={{ whiteSpace: "nowrap" }}>
            {new Date(entry.created_at).toLocaleDateString()}
          </span>
        </div>
      ))}
    </div>
  )
}
