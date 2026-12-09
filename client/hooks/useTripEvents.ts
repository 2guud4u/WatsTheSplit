import { useEffect, useState } from "react"
import { api } from "../services/api.ts"

// Live-reload: re-run `load` on every change to the given trips (SSE from
// other clients plus our own mutation echo). Omit tokens when unknown yet
// (e.g. journey before data loads).
export function useTripEvents(tokens: string[] | null, load: () => void) {
  // Depend on the join key, not the array: a fresh `tokens` array each render
  // would re-subscribe every time.
  useEffect(() => {
    if (!tokens || tokens.length === 0) return
    return api.watch(tokens, load)
  }, [tokens?.join(","), load])
}
