import React, { useState } from "react"
import { Awards } from "../components/Awards.tsx"
import { SelfChip } from "../components/Chips.tsx"
import { HeaderTag } from "../components/HeaderTag.tsx"
import { HistoryCard } from "../components/HistoryCard.tsx"
import { Icon } from "../components/Icon.tsx"
import { DetailModal, MarkPaidModal, TripsTab } from "../components/JourneyCards.tsx"
import { JourneySettings } from "../components/JourneySettings.tsx"
import { Modal } from "../components/Modal.tsx"
import { OweCard } from "../components/OweCard.tsx"
import { PageHead, Tabs } from "../components/PageHead.tsx"
import { ShareLink } from "../components/ShareLink.tsx"
import { SignInButton } from "../components/SignIn.tsx"
import { useJourney } from "../hooks/useJourney.ts"
import { useTabMemory } from "../hooks/useTabMemory.ts"
import type { JourneyView as JourneyData, JourneyTrip as JTrip, Me, Transfer } from "../services/api.ts"
import { BASE, describeError, isApiError } from "../services/api.ts"
import { fmtUnits } from "../utils/format.ts"

const HOME = { href: "#/", label: "Home" }

export default function JourneyView({
  token,
  account,
  reloadMe,
}: {
  token: string
  /** the signed-in account (email identity), for settings */
  account: Me
  reloadMe: () => void
}) {
  const [addOpen, setAddOpen] = useState(false)
  const { data, err, load, actions } = useJourney(token)

  const [paying, setPaying] = useState<Transfer | null>(null)
  const [detail, setDetail] = useState<Transfer | null>(null)
  const [expandedTrips, setExpandedTrips] = useState<Set<string>>(new Set())
  const [showInvite, setShowInvite] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [pendingClaim, setPendingClaim] = useState<{
    t: JTrip
    input: { member_id: string } | { name: string }
    label: string
    curUsed: boolean
  } | null>(null)
  // in-app replacement for the native prompt() (which looks horrible on mobile):
  // the trip being named for + the draft name. Top-level state so the modal
  // input is stable across re-renders (no nested component).
  const [newNameFor, setNewNameFor] = useState<JTrip | null>(null)
  const [newNameDraft, setNewNameDraft] = useState("")

  const wrappedLive = !!data?.fun
  const { tab, setTab, wrappedUnread } = useTabMemory<"trips" | "owed" | "youowe" | "people" | "fun" | "history">(
    `j:${token}`,
    ["trips", "owed", "youowe", "people", "fun", "history"],
    "trips",
    wrappedLive
  )

  if (err) {
    if (!isApiError(err, "no_access")) {
      return (
        <>
          <PageHead title="Journey" back={HOME} />
          <div className="card">
            <p className="error" role="alert">
              {describeError(err)}
            </p>
            <button type="button" onClick={() => void load()}>
              Try again
            </button>
          </div>
        </>
      )
    }
    // Journey link open but no trip access yet: the join button records
    // the grant, then the page reloads with trips + claim chips.
    return (
      <>
        <PageHead title="Shared journey" back={HOME} />
        <div className="card">
          <p className="muted">
            This journey link lets you view every trip in it and add yourself to the ones you joined.
          </p>
          <div className="inline-row">
            <button
              type="button"
              className="primary"
              onClick={async () => {
                await actions.join()
              }}
            >
              Open journey
            </button>
            <SignInButton
              label="Already in a trip? Sign in"
              onSignedIn={() => {
                reloadMe()
                void load()
              }}
            />
          </div>
        </div>
      </>
    )
  }
  if (!data) {
    return (
      <div className="card skeleton-card" aria-busy="true" aria-label="Loading journey">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line" />
        <div className="skeleton-line skeleton-short" />
      </div>
    )
  }
  const j = data.journey
  const cur = j.settle_currency
  const link = `${location.origin}${BASE}/#/j/${j.token}`
  const myMembers = data.members.filter((m) => data.my_member_ids.includes(m.id))
  const hiddenPeople = new Set<string>()
  for (const m of data.members) {
    if (m.opted_out_fun) {
      hiddenPeople.add(m.key)
    }
  }
  const allHidden = myMembers.length > 0 && myMembers.every((m) => hiddenPeople.has(m.key))
  const me = data.persons.filter((p) => p.memberIds.some((id) => data.my_member_ids.includes(id)))
  const addTrip = async (tt: string) => {
    await actions.addTrip(tt)
    setAddOpen(false)
  }
  // Claim (or re-claim) a member in a trip. Switching away from a claimed
  // member confirms first — its expenses keep the old attribution.
  const requestClaim = (t: JTrip, input: { member_id: string } | { name: string }, label: string) => {
    const cur = t.members.find((mm) => data.my_member_ids.includes(mm.id))
    if (!cur) {
      return void ("member_id" in input
        ? actions.claim(t.token, input.member_id)
        : actions.claimByName(t.token, input.name))
    }
    setPendingClaim({ t, input, label, curUsed: cur.used })
  }
  const confirmClaim = async () => {
    const p = pendingClaim
    setPendingClaim(null)
    if (p && "member_id" in p.input) {
      await actions.claim(p.t.token, p.input.member_id)
    } else if (p && "name" in p.input) {
      await actions.claimByName(p.t.token, p.input.name)
    }
  }
  const openNewName = (t: JTrip) => {
    setNewNameFor(t)
    setNewNameDraft("")
  }
  const confirmNewName = async () => {
    const name = newNameDraft.trim()
    if (!name || !newNameFor) {
      return
    }
    setNewNameFor(null)
    setNewNameDraft("")
    requestClaim(newNameFor, { name }, name)
  }

  // group members by merge key for the people panel
  const grouped = new Map<string, JourneyData["members"]>()
  for (const m of data.members) {
    grouped.set(m.key, [...(grouped.get(m.key) ?? []), m])
  }

  return (
    <>
      <div className="hero">
        <PageHead back={HOME}>
          <button type="button" className="link" onClick={() => setShowInvite(!showInvite)}>
            Invite
          </button>
          <button type="button" className="link" onClick={() => setShowSettings(!showSettings)}>
            Settings
          </button>
        </PageHead>
        <HeaderTag
          title={j.name}
          route={{ from: cur, to: cur, caption: `One shared balance in ${cur}. Settle up inside each trip.` }}
        >
          {/* my person chips: the merged members this session has claimed */}
          {me.length > 0 && (
            <div className="inline-row">
              {me.map((p) => (
                <SelfChip key={p.key} name={p.name} linked={p.linked} />
              ))}
            </div>
          )}
          {!data.signed_in && (
            <p className="muted">
              {me.length > 0 && "Anyone with the link can claim your name. "}
              <SignInButton
                label={me.length > 0 ? "Sign in to lock it" : "Sign in"}
                onSignedIn={() => {
                  reloadMe()
                  void load()
                }}
              />
            </p>
          )}
        </HeaderTag>
      </div>

      {showInvite && (
        <Modal title="Invite" onClose={() => setShowInvite(false)}>
          <ShareLink url={link} note="Anyone with this link can view the trips and add themselves — keep it private." />
        </Modal>
      )}

      {showSettings && (
        <JourneySettings
          data={data}
          patchSettings={actions.patchSettings}
          setTripDates={actions.setTripDates}
          dissolve={actions.dissolve}
          savePayment={actions.savePayment}
          account={account}
          reloadMe={reloadMe}
          onClose={() => setShowSettings(false)}
        />
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        highlight={wrappedUnread ? "fun" : undefined}
        tabs={[
          ["trips", "Trips"],
          ["owed", "Owed to you"],
          ["youowe", "You owe"],
          ["people", "People"],
          ...(wrappedLive ? [["fun", "Wrapped"] as const] : []),
          ["history", "History"],
        ]}
      />

      {tab === "fun" && data.fun && (
        <Awards
          title="Journey Wrapped"
          scope="journey"
          board={data.fun}
          currency={cur}
          awardPrivacy={
            myMembers.length > 0
              ? { token, hidden: allHidden, onHide: () => actions.optOutFunAll(myMembers.map((m) => m.id)) }
              : undefined
          }
        />
      )}

      {tab === "trips" && (
        <TripsTab
          data={data}
          cur={cur}
          actions={actions}
          requestClaim={requestClaim}
          openNewName={openNewName}
          expandedTrips={expandedTrips}
          setExpandedTrips={setExpandedTrips}
          addOpen={addOpen}
          setAddOpen={setAddOpen}
          addTrip={addTrip}
        />
      )}

      {(tab === "owed" || tab === "youowe") &&
        (() => {
          // viewer's person keys: persons containing any of my_member_ids
          const mine = new Set(data.members.filter((m) => data.my_member_ids.includes(m.id)).map((m) => m.key))
          const rows = data.transfers.filter((tr) =>
            mine.size === 0 ? tab === "owed" : tab === "owed" ? mine.has(tr.to_key) : mine.has(tr.from_key)
          )
          // The payee's Payment Method: a person's member (across its trips)
          // with the linked account's payment.
          const paymentFor = (key: string) => {
            const m = data.members.find((mm) => mm.key === key && mm.payment)
            return m?.payment ?? null
          }
          return (
            <div className="card">
              {mine.size === 0 && <p className="muted">You haven&apos;t joined a trip yet — showing everything.</p>}
              {rows.length === 0 && (
                <p className="empty">
                  {mine.size === 0
                    ? "No balances yet."
                    : tab === "owed"
                      ? "Nobody owes you a thing."
                      : "You're all square. Go get a snack."}
                </p>
              )}
              {rows.length > 0 &&
                (mine.size === 0 ? (
                  <div className="owe-grid">
                    {rows.map((tr) => (
                      <div key={tr.from_key + tr.to_key} className="list-row">
                        <span>
                          {tr.from} owes {tr.to}
                        </span>
                        <b>{fmtUnits(tr.amount, cur)}</b>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="owe-grid">
                    {rows.map((tr) => (
                      <OweCard
                        key={tr.from_key + tr.to_key}
                        name={tab === "owed" ? tr.from : tr.to}
                        amount={tr.amount}
                        currency={cur}
                        dir={tab === "owed" ? "in" : "out"}
                        onConfirm={() => setPaying(tr)}
                        onDetails={tr.parts.some((p) => p.log.length > 0) ? () => setDetail(tr) : undefined}
                        payment={paymentFor(tab === "owed" ? tr.from_key : tr.to_key)}
                      />
                    ))}
                  </div>
                ))}
              {paying && (
                <MarkPaidModal
                  transfer={paying}
                  currency={cur}
                  trips={data.trips}
                  settlePart={actions.settlePart}
                  onClose={() => setPaying(null)}
                  onDone={() => {
                    setPaying(null)
                    void load()
                  }}
                />
              )}
              {detail && (
                <DetailModal
                  transfer={detail}
                  currency={cur}
                  members={data.trips}
                  journeyToken={token}
                  onClose={() => setDetail(null)}
                />
              )}
            </div>
          )
        })()}

      {tab === "people" && (
        <>
          {data.mergeHints.length > 0 && (
            <div className="card">
              {data.mergeHints.map((h) => (
                <div key={h.name} className="list-row">
                  <span>
                    <b>{h.name}</b> appears in {h.trips.join(" and ")} — same person?
                  </span>
                  <button type="button" className="link" onClick={() => actions.merge(h.member_ids)}>
                    Merge
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="card">
            {[...grouped.entries()].map(([key, ms]) => {
              const person = data.persons.find((p) => p.key === key)
              const merged = ms.length > 1
              return (
                <div key={key} className="list-row">
                  <span>
                    {person?.name ?? ms[0]?.name}
                    {merged && <span className="muted"> ({ms.map((m) => m.trip_name).join(" + ")})</span>}
                    {ms.some((m) => m.linked) && (
                      <>
                        {" "}
                        <Icon name="check" label="linked to an account" />
                      </>
                    )}
                  </span>
                  {merged && ms.length > 1 && (
                    <span className="muted">
                      {ms.map((m) => (
                        <button
                          type="button"
                          key={m.id}
                          className="link"
                          style={{ fontSize: 11 }}
                          onClick={() => actions.unmerge(m.id)}
                        >
                          Unmerge {m.trip_name}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
      {tab === "history" && <HistoryCard journey={token} trips={data.trips} />}
      {pendingClaim && (
        <Modal
          title={
            <>
              Switch to {pendingClaim.label} in {pendingClaim.t.name}?
            </>
          }
          onClose={() => setPendingClaim(null)}
        >
          {pendingClaim.curUsed && (
            <p className="warn">Expenses and payments recorded under your current name stay attributed to it.</p>
          )}
          <div className="modal-btns">
            <button type="button" onClick={() => setPendingClaim(null)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={confirmClaim}>
              Switch
            </button>
          </div>
        </Modal>
      )}
      {newNameFor && (
        <Modal title={<>Join {newNameFor.name} as</>} onClose={() => setNewNameFor(null)}>
          <div className="field">
            <label className="field-label" htmlFor="journey-join-name">
              Your name
            </label>
            <input
              id="journey-join-name"
              className="full-width"
              autoFocus
              value={newNameDraft}
              placeholder="e.g. Dave"
              onChange={(e) => setNewNameDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && confirmNewName()}
            />
          </div>
          <div className="modal-btns">
            <button type="button" onClick={() => setNewNameFor(null)}>
              Cancel
            </button>
            <button type="button" className="primary" disabled={!newNameDraft.trim()} onClick={confirmNewName}>
              Join
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
