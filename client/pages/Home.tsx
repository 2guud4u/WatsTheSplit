import React, { useEffect, useState } from "react"
import type { DateRange } from "react-day-picker"
import logo from "../assets/logo-320.webp"
import { CurrencyPicker } from "../components/CurrencyPicker.tsx"
import { Icon } from "../components/Icon.tsx"
import { Modal } from "../components/Modal.tsx"
import { RangePicker } from "../components/RangePicker.tsx"
import { SignInButton } from "../components/SignIn.tsx"
import type { AccessibleTrip, Config, JourneySummary, Me, TripSummary } from "../services/api.ts"
import { homeActions } from "../services/homeActions.ts"
import { getRecent } from "../utils/types.ts"

export default function Home({ config, me, reloadMe }: { config: Config | null; me: Me; reloadMe: () => void }) {
  const [name, setName] = useState("")
  const [range, setRange] = useState<DateRange | undefined>()
  const [tripCur, setTripCur] = useState("")
  const [settleCur, setSettleCur] = useState("")
  const [members, setMembers] = useState<string[]>([])
  const [memberInput, setMemberInput] = useState("")
  const [showCreate, setShowCreate] = useState(false)
  const [pw, setPw] = useState("")
  const [err, setErr] = useState("")
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showJourney, setShowJourney] = useState(false)
  const [jName, setJName] = useState("")
  const [jPicked, setJPicked] = useState<Set<string>>(new Set())
  const [jTrips, setJTrips] = useState<AccessibleTrip[]>([])
  // a journey takes the currency of its first picked trip; others must match
  const jCur = jTrips.find((t) => jPicked.has(t.token))?.settle_currency ?? ""

  const openJourneyModal = async () => {
    setShowJourney(true)
    const r = await homeActions.accessibleTrips()
    setJTrips(r.trips.filter((t) => !t.journey))
  }
  const createJourney = async () => {
    try {
      const r = await homeActions.createJourney({
        name: jName,
        trip_tokens: [...jPicked],
      })
      location.hash = `#/j/${r.token}`
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error))
    }
  }

  const openCreateModal = () => {
    setShowCreate(true)
    homeActions
      .memberSuggestions()
      .then((r) => setSuggestions(r.suggestions))
      .catch(() => {})
  }
  const currencies = config?.currencies ?? []

  const create = async () => {
    try {
      const r = await homeActions.createTrip({
        name,
        start_date: range?.from ? range.from.toISOString().slice(0, 10) : null,
        end_date: range?.to ? range.to.toISOString().slice(0, 10) : null,
        trip_currency: tripCur,
        settle_currency: settleCur,
        password: pw,
        members,
      })
      location.hash = `#/t/${r.token}`
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error))
    }
  }

  const addMember = () => {
    const n = memberInput.trim()
    if (!n) {
      return
    }
    if (!members.some((m) => m.toLowerCase() === n.toLowerCase())) {
      setMembers([...members, n])
    }
    setMemberInput("")
  }

  return (
    <>
      <div className="hero hero-home">
        <header className="tag">
          <div className="home-brand">
            <div className="home-brand-copy">
              <h1>WatsTheSplit</h1>
              <p className="home-tagline">Split trip expenses with friends. No sign-in required.</p>
            </div>
            <img className="home-logo" src={logo} alt="" width={160} height={160} />
          </div>
          <div className="inline-row home-actions">
            <button type="button" className="primary" onClick={openCreateModal}>
              Create a trip
            </button>
            <button type="button" className="hero-secondary" onClick={openJourneyModal}>
              Create a journey
            </button>
          </div>
        </header>
      </div>
      <div className="card">
        <div className="inline-row" style={{ justifyContent: "space-between" }}>
          {me.user ? (
            <>
              <span>
                Signed in as <b>{me.user.name || me.user.email}</b>
              </span>
              <button
                type="button"
                className="link"
                onClick={async () => {
                  await homeActions.signOut()
                  reloadMe()
                }}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <span className="muted">Keep your identity across devices</span>
              <SignInButton onSignedIn={reloadMe} />
            </>
          )}
        </div>
      </div>

      {showJourney && (
        <Modal title="Create a journey" onClose={() => setShowJourney(false)}>
          <p className="muted">
            A journey shares one &quot;who owes who&quot; balance across trips that settle in the same currency.
          </p>
          <div className="field">
            <label className="field-label" htmlFor="journey-name">
              Name
            </label>
            <input
              id="journey-name"
              className="full-width"
              autoFocus
              value={jName}
              onChange={(e) => setJName(e.target.value)}
              placeholder="e.g. Asia 2026"
            />
          </div>
          <div className="field">
            <span className="field-label">Trips to include — tap to select</span>
            {jTrips.length === 0 ? (
              <p className="muted">No trips available — create trips first, or open them on this device.</p>
            ) : (
              <div className="name-chips" style={{ flexDirection: "column", alignItems: "stretch" }}>
                {jTrips.map((t) => {
                  const blocked = !!jCur && t.settle_currency !== jCur
                  return (
                    <button
                      type="button"
                      key={t.token}
                      disabled={blocked}
                      className={`name-chip${jPicked.has(t.token) ? " name-chip-picked" : ""}`}
                      style={{ textAlign: "left", padding: "10px 14px", cursor: blocked ? "not-allowed" : "pointer" }}
                      onClick={() =>
                        setJPicked((s) => {
                          const n = new Set(s)
                          if (n.has(t.token)) {
                            n.delete(t.token)
                          } else {
                            n.add(t.token)
                          }
                          return n
                        })
                      }
                    >
                      {jPicked.has(t.token) && <Icon name="check" />}
                      {t.name}
                      <span className="muted">
                        {" "}
                        · {t.settle_currency}
                        {blocked ? ` — journey is ${jCur}` : ""}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
          {err && <div className="error">{err}</div>}
          <div className="modal-btns">
            <button type="button" className="link" onClick={() => setShowJourney(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              onClick={createJourney}
              disabled={!jName.trim() || jPicked.size === 0}
            >
              Create journey
            </button>
          </div>
        </Modal>
      )}

      {showCreate && (
        <Modal title="Create a trip" onClose={() => setShowCreate(false)}>
          <div className="field">
            <label className="field-label" htmlFor="trip-name">
              Name
            </label>
            <input
              id="trip-name"
              className="full-width"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Japan 2026"
              onKeyDown={(e) => e.key === "Enter" && create()}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="trip-password">
              Password (required)
            </label>
            <input
              id="trip-password"
              className="full-width"
              type="text"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder="Friends need it — the share link carries it"
              onKeyDown={(e) => e.key === "Enter" && create()}
            />
          </div>
          <div className="inline-row">
            <div className="field">
              <label className="field-label" htmlFor="trip-currency">
                Trip currency
              </label>
              <CurrencyPicker id="trip-currency" value={tripCur} options={currencies} onChange={setTripCur} />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="trip-settle-currency">
                Settlement currency
              </label>
              <CurrencyPicker
                id="trip-settle-currency"
                value={settleCur}
                options={currencies}
                onChange={setSettleCur}
              />
            </div>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="trip-member-input">
              Members (optional)
            </label>
            {members.length > 0 && (
              <div className="name-chips">
                {members.map((m) => (
                  <span key={m} className="name-chip">
                    {m}
                    <button
                      type="button"
                      className="name-chip-x"
                      onClick={() => setMembers(members.filter((x) => x !== m))}
                      aria-label={`Remove ${m}`}
                    >
                      <Icon name="close" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="inline-row">
              <input
                id="trip-member-input"
                className="full-width"
                value={memberInput}
                placeholder="Add a name — they'll pick it when they join"
                onChange={(e) => setMemberInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    addMember()
                  }
                }}
              />
              <button type="button" onClick={addMember} disabled={!memberInput.trim()}>
                Add
              </button>
            </div>
            {(() => {
              const q = memberInput.trim().toLowerCase()
              const opts = suggestions.filter(
                (s) => !members.some((m) => m.toLowerCase() === s.toLowerCase()) && (!q || s.toLowerCase().includes(q))
              )
              return (
                opts.length > 0 && (
                  <div className="name-chips">
                    {opts.slice(0, 8).map((s) => (
                      <button
                        type="button"
                        key={s}
                        className="name-chip"
                        style={{ cursor: "pointer" }}
                        onClick={() => {
                          setMembers([...members, s])
                          setMemberInput("")
                        }}
                      >
                        + {s}
                      </button>
                    ))}
                  </div>
                )
              )
            })()}
          </div>
          <details className="expand">
            <summary>
              Dates (optional)
              {range?.from
                ? ` — ${range.from.toISOString().slice(0, 10)}${range.to ? " → " + range.to.toISOString().slice(0, 10) : " → …"}`
                : ""}
            </summary>
            <RangePicker value={range} onChange={setRange} />
          </details>
          {err && <div className="error">{err}</div>}
          <div className="modal-btns">
            <button type="button" className="link" onClick={() => setShowCreate(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              onClick={create}
              disabled={!name.trim() || !tripCur || !settleCur || !pw.trim()}
            >
              Create trip
            </button>
          </div>
        </Modal>
      )}

      <RecentTrips me={me} />
    </>
  )
}

function RecentTrips({ me }: { me: Me }) {
  const [myTrips, setMyTrips] = useState<TripSummary[]>([])
  const [myJourneys, setMyJourneys] = useState<JourneySummary[]>([])
  useEffect(() => {
    homeActions
      .myJourneys()
      .then((r) => setMyJourneys(r.journeys))
      .catch(() => {})
    if (me.user) {
      void homeActions.myTrips().then((r) => setMyTrips(r.trips))
    }
  }, [me.user])
  const recent = getRecent()
  return (
    <>
      {me.user && myTrips.length > 0 && (
        <>
          <h2>My trips</h2>
          <div className="card">
            {myTrips.map((t) => (
              <div key={t.token} className="list-row">
                <a href={`#/t/${t.token}`}>{t.name}</a>
              </div>
            ))}
          </div>
        </>
      )}
      {myJourneys.length > 0 && (
        <>
          <h2>My journeys</h2>
          <div className="card">
            {myJourneys.map((j) => (
              <div key={j.token} className="list-row">
                <a href={`#/j/${j.token}`}>{j.name}</a>
              </div>
            ))}
          </div>
        </>
      )}
      {recent.length > 0 && (
        <>
          <h2>Recent on this device</h2>
          <div className="card">
            {recent.map((t) => (
              <div key={t.token} className="list-row">
                <a href={`#/t/${t.token}`}>{t.name}</a>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}
