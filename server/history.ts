import type { HistoryEntry, HistoryValue, JourneyHistoryEntry } from "../shared/wire.ts"
import { stmt } from "./db.ts"

type StoredValues = { old_value: string | null; new_value: string | null }
type Stored<Entry> = Omit<Entry, keyof StoredValues> & StoredValues

function decodeValue(raw: string | null): HistoryValue | null {
  if (raw === null) {
    return null
  }
  try {
    const value: unknown = JSON.parse(raw)
    if (value && typeof value === "object" && "kind" in value && typeof value.kind === "string") {
      return value as HistoryValue
    }
  } catch {
    // Changes recorded before structured values contain plain text.
  }
  return { kind: "text", text: raw }
}

function decode<Row extends StoredValues>(
  row: Row
): Omit<Row, keyof StoredValues> & Pick<HistoryEntry, keyof StoredValues> {
  return { ...row, old_value: decodeValue(row.old_value), new_value: decodeValue(row.new_value) }
}

/** Expense and Settlement Changes for a Trip, newest first. */
export function tripHistory(token: string): HistoryEntry[] {
  return stmt<Stored<HistoryEntry>, [string]>(
    "SELECT * FROM expense_history WHERE trip_token = ? ORDER BY created_at DESC"
  )
    .all(token)
    .map(decode)
}

/** Journey-level Changes, independent of the member Trips' History. */
export function journeyHistory(token: string): JourneyHistoryEntry[] {
  return stmt<Stored<JourneyHistoryEntry>, [string]>(
    "SELECT id, kind, entity_name, field, old_value, new_value, by, created_at FROM journey_history WHERE journey_token = ? ORDER BY created_at DESC, id DESC"
  )
    .all(token)
    .map(decode)
}
