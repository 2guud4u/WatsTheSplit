// Boot: open the db, wire adapters, serve. All app behaviour lives in app.ts —
// createApp(deps) is importable by tests with a :memory: db and a captured mailer.

import { createApp } from "./app.ts"
import { consoleMailer, resendMailer } from "./auth.ts"
import { openDb } from "./db.ts"
import { DEMO_JOURNEY_TOKEN, DEMO_TOKEN, seedDemo } from "./demo.ts"
import { startFxLoop } from "./fx.ts"
import { startNudgeLoop } from "./nudge.ts"

const PORT = Number(process.env.PORT ?? 8081)
const BASE_URL = (process.env.BASE_URL ?? `http://localhost:${PORT}`).replace(/\/$/, "")
const DIST = new URL("../dist", import.meta.url).pathname

openDb()
startFxLoop()

const resendKey = process.env.RESEND_API_KEY ?? ""
const mailer = resendKey
  ? resendMailer(resendKey, process.env.EMAIL_FROM ?? "WatsTheSplit <onboarding@resend.dev>")
  : consoleMailer
const app = createApp({ mailer, baseUrl: BASE_URL, dist: DIST })

// Payment Nudge firing loop (boot pass + 15 min ticks); NUDGE_OFF silences it
// for smoke runs.
if (!process.env.NUDGE_OFF) {
  startNudgeLoop({ mailer, baseUrl: BASE_URL, now: () => new Date() })
}

Bun.serve({ port: PORT, fetch: app })
try {
  if (seedDemo()) {
    console.log(`demo trip: http://localhost:${PORT}/#/t/${DEMO_TOKEN}`)
    console.log(`demo journey: http://localhost:${PORT}/#/j/${DEMO_JOURNEY_TOKEN}`)
  }
} catch (error) {
  console.error("demo seed failed:", error)
}
console.log(`WatsTheSplit on http://localhost:${PORT}`)
