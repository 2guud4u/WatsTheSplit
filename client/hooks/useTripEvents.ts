import { useEffect } from "react"
import { api } from "../services/api.ts"

// Live-reload: re-run `load` on every change to the given trips (SSE from
// other clients plus our own mutation echo). Omit tokens when unknown yet
// (e.g. journey before data loads).
export function useTripEvents(tokens: string[] | null, load: () => Promise<unknown>) {
  // Depend on the joined key, not the array: callers pass a fresh array each
  // render, which would re-subscribe every time. Tokens are [A-Za-z0-9]+, so
  // the split round-trips.
  const key = tokens?.join(",") ?? ""
  useEffect(() => {
    if (!key) {
      return
    }
    return api.watch(key.split(","), () => void load())
  }, [key, load])
}
