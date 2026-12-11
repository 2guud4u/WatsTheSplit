import { useCallback, useEffect, useState } from "react"
import type {
  ClaimInput,
  ExpensePatch,
  NewExpense,
  NewSettlement,
  TripSettingsPatch,
  TripView,
} from "../services/api.ts"
import { api, describeError } from "../services/api.ts"
import { addRecent } from "../utils/types.ts"
import { useTripEvents } from "./useTripEvents.ts"

// Trip screen model: owns the TripView fetch (incl. the password gate and the
// ?pw= share-link probe), live-reload wiring, and every mutation the view can
// trigger. The view renders `data` and calls `actions.*` — it never touches
// the api directly.
export function useTrip(token: string) {
  const [data, setData] = useState<TripView | null>(null)
  const [needsPassword, setNeedsPassword] = useState(false)
  const [loadError, setLoadError] = useState("")

  const load = useCallback(async () => {
    const d = await api
      .call("GET /api/trips/:trip", { trip: token }, { password_required: () => "locked" as const })
      .catch((error: unknown) => {
        setLoadError(describeError(error))
        return null
      })
    if (d === "locked") {
      setNeedsPassword(true)
      return
    }
    if (!d) {
      return
    }
    setLoadError("")
    setData(d)
    setNeedsPassword(false)
    addRecent(token, d.trip.name)
  }, [token])

  useEffect(() => {
    ;(async () => {
      // Share links carry ?pw= in the hash (never sent to the server). POST it
      // BEFORE the first load: both would otherwise race to create separate
      // anonymous sessions and consent could land on the losing cookie.
      const m = /\?pw=([^&]*)/.exec(location.hash)
      if (m) {
        await (async () => {
          const password = decodeURIComponent(m[1] ?? "")
          await api.call("POST /api/trips/:trip/password", { trip: token, password })
        })().catch(() => {})
        history.replaceState(null, "", location.pathname + location.search + location.hash.replace(/\?pw=[^&]*/, ""))
      }
      void load()
    })().catch(() => {})
    const onFocus = () => void load()
    addEventListener("focus", onFocus)
    return () => {
      removeEventListener("focus", onFocus)
    }
  }, [token, load])
  useTripEvents([token], load)

  const actions = {
    // Password form: "bad" → wrong-password error; "wait" → throttle message;
    // "ok" → unlock + reload.
    unlock: async (password: string): Promise<"ok" | "bad" | "wait" | "offline"> => {
      const r = await api
        .call(
          "POST /api/trips/:trip/password",
          { trip: token, password },
          {
            wrong_password: () => "bad" as const,
            too_many_passwords: () => "wait" as const,
          }
        )
        .catch(() => "offline" as const)
      if (typeof r === "string") {
        return r
      }
      setNeedsPassword(false)
      void load()
      return "ok"
    },
    claim: async (input: ClaimInput) => {
      await api.call("POST /api/trips/:trip/claim", { trip: token, ...input })
      void load()
    },
    optOutFun: async (memberId: string) => {
      await api.call("PATCH /api/members/:member", { member: memberId, opted_out_fun: true })
      void load()
    },
    detailView: () => {
      api.call("POST /api/trips/:trip/detail-view", { trip: token }).catch(() => {})
    },
    // Save the current member's Payment Method. Linked members write to the
    // account (shared across trips); unlinked members write to their own row
    // (this trip). The caller never decides which — it just passes the values.
    savePayment: async (payment: { phone: string | null; venmo: string | null; cash_app: string | null }) => {
      const me = data?.me
      if (me?.linked) {
        await api.call("PUT /api/me", { payment })
      } else {
        const memberId = me?.id
        if (memberId) {
          await api.call("PATCH /api/members/:member", { member: memberId, payment })
        }
      }
      void load()
    },
    createExpense: async (input: NewExpense) => {
      return api.call("POST /api/trips/:trip/expenses", { trip: token, ...input })
    },
    // Set/patch the category of an already-created expense (the post-create prompt).
    patchExpense: async (expenseId: string, patch: ExpensePatch) => {
      await api.call("PATCH /api/expenses/:expense", { expense: expenseId, ...patch })
      void load()
    },
    settle: async (input: NewSettlement) => {
      await api.call("POST /api/trips/:trip/settlements", { trip: token, ...input })
      void load()
    },
    // No explicit reload: the watch echo refreshes.
    deleteSettlement: (id: string) => api.call("DELETE /api/settlements/:settlement", { settlement: id }),
    patchSettings: async (patch: TripSettingsPatch) => {
      await api.call("PATCH /api/trips/:trip/settings", { trip: token, ...patch })
      void load()
    },
    addMember: async (name: string) => {
      await api.call("POST /api/trips/:trip/members", { trip: token, name })
      void load()
    },
    removeMember: async (memberId: string) => {
      await api.call("DELETE /api/members/:member", { member: memberId })
      void load()
    },
    deleteTrip: async (name: string) => {
      await api.call("DELETE /api/trips/:trip", { trip: token, name })
    },
  }

  return { data, needsPassword, load, loadError, actions }
}

export interface TripModel {
  data: TripView | null
  needsPassword: boolean
  load: () => Promise<void>
  actions: {
    unlock: (password: string) => Promise<"ok" | "bad" | "wait" | "offline">
    claim: (input: ClaimInput) => Promise<void>
    optOutFun: (memberId: string) => Promise<void>
    detailView: () => void
    createExpense: (input: NewExpense) => Promise<{ id: string }>
    patchExpense: (expenseId: string, patch: ExpensePatch) => Promise<void>
    settle: (input: NewSettlement) => Promise<void>
    deleteSettlement: (id: string) => Promise<unknown>
    patchSettings: (patch: TripSettingsPatch) => Promise<void>
    addMember: (name: string) => Promise<void>
    removeMember: (memberId: string) => Promise<void>
    deleteTrip: (name: string) => Promise<void>
  }
}
