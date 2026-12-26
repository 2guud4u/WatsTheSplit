import React, { useEffect, useState } from "react"
import { Awards } from "../components/Awards.tsx"
import { SelfChip } from "../components/Chips.tsx"
import { ClaimCard } from "../components/ClaimCard.tsx"
import { CurrencyPicker } from "../components/CurrencyPicker.tsx"
import { ExpenseListRow } from "../components/ExpenseListRow.tsx"
import { HeaderTag } from "../components/HeaderTag.tsx"
import { HistoryCard } from "../components/HistoryCard.tsx"
import { Icon } from "../components/Icon.tsx"
import { Modal } from "../components/Modal.tsx"
import { memberName, OweCard } from "../components/OweCard.tsx"
import { OweDetailsModal } from "../components/OweDetailsModal.tsx"
import { PageHead, Tabs } from "../components/PageHead.tsx"
import {
  markPaymentPromptSeen,
  PaymentPromptModal,
  paymentHasInfo,
  paymentPromptSeen,
} from "../components/PaymentForm.tsx"
import { Settings } from "../components/Settings.tsx"
import { SettleCard } from "../components/SettleCard.tsx"
import { ShareLink } from "../components/ShareLink.tsx"
import { SignInButton } from "../components/SignIn.tsx"
import { showSnack } from "../components/Snack.tsx"
import { TripDetails } from "../components/TripDetails.tsx"
import { useTabMemory } from "../hooks/useTabMemory.ts"
import { useTrip } from "../hooks/useTrip.ts"
import type { ClaimInput, Config, Me, TripView as TripData } from "../services/api.ts"
import { BASE, describeError } from "../services/api.ts"
import { CATEGORIES, decimals, fmt, fmtDayRange, fmtUnits, toMinor } from "../utils/format.ts"

const HOME = { href: "#/", label: "Home" }

// One owe-card with its own details modal. Defined at module level (NOT inside
// TripView's render) so React keeps the same component instance across
// re-renders: opening details fires a mutation, which echoes back into
// `load()` → re-render, and a component defined inline inside the render
// would have its `mathOpen` state reset to false, closing the modal.
function Owe({
  p,
  dir,
  data,
  readOnly,
  markPaid,
  onDetail,
}: {
  p: { from: string; to: string; amount: number }
  dir: "in" | "out"
  data: TripData
  readOnly: boolean
  markPaid: (p: { from: string; to: string; amount: number }) => Promise<void>
  onDetail: () => void
}) {
  const other = dir === "in" ? p.from : p.to
  const m = data.members.find((mm) => mm.id === other)
  const fwd = data.balance_log?.[`${p.from}>${p.to}`] ?? []
  const [mathOpen, setMathOpen] = useState(false)
  const [showRate, setShowRate] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const rev = data.balance_log?.[`${p.to}>${p.from}`] ?? []
  const entries = [...fwd.map((en) => ({ ...en, sign: 1 })), ...rev.map((en) => ({ ...en, sign: -1 }))]
  return (
    <>
      <OweCard
        name={m?.name ?? "?"}
        amount={p.amount}
        currency={data.trip.settle_currency}
        dir={dir}
        onConfirm={
          readOnly || data.unfinished_count > 0
            ? undefined
            : async () => {
                setConfirmOpen(true)
              }
        }
        onDetails={
          entries.length
            ? () => {
                setMathOpen(true)
                onDetail()
              }
            : undefined
        }
        payment={m?.payment}
      />
      {mathOpen && (
        <OweDetailsModal
          title={`${m?.name ?? "?"} · ${fmtUnits(p.amount, data.trip.settle_currency)}`}
          currency={data.trip.settle_currency}
          entries={entries}
          hrefFor={(en) => `#/t/${data.trip.token}/e/${en.expense_id}`}
          labelFor={(en) =>
            en.kind === "settlement"
              ? `${memberName(data.members, en.sign > 0 ? p.from : p.to)} paid ${memberName(data.members, en.sign > 0 ? p.to : p.from)}`
              : en.label
          }
          showRate={showRate}
          onShowRate={() => setShowRate(!showRate)}
          footer={
            <div className="math-row math-total">
              <span>= net</span>
              <span className="amt">{fmtUnits(p.amount, data.trip.settle_currency)}</span>
            </div>
          }
          onClose={() => {
            setMathOpen(false)
            setShowRate(false)
          }}
        />
      )}
      {confirmOpen && (
        <Modal title="Mark paid?" onClose={() => !confirming && setConfirmOpen(false)}>
          <p>
            Record that <strong>{memberName(data.members, p.from)}</strong> paid{" "}
            <strong>{memberName(data.members, p.to)}</strong> {fmtUnits(p.amount, data.trip.settle_currency)}?
          </p>
          <div className="modal-actions">
            <button type="button" className="secondary" disabled={confirming} onClick={() => setConfirmOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              disabled={confirming}
              onClick={async () => {
                setConfirming(true)
                try {
                  await markPaid(p)
                  setConfirmOpen(false)
                } finally {
                  setConfirming(false)
                }
              }}
            >
              {confirming ? "Recording…" : "Mark paid"}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

export default function TripView({
  token,
  config,
  account,
  reloadMe,
}: {
  token: string
  config: Config | null
  /** the signed-in account (email identity), for settings */
  account: Me
  reloadMe: () => void
}) {
  const vm = useTrip(token)
  const { data, needsPassword, load, actions } = vm
  const [password, setPassword] = useState("")
  const [pwErr, setPwErr] = useState("")
  const [expName, setExpName] = useState("")
  const [expTotal, setExpTotal] = useState("")
  const [expCur, setExpCur] = useState<string | null>(null)

  const [showAddExpense, setShowAddExpense] = useState(false)
  const [showAllExpenses, setShowAllExpenses] = useState(false)
  const [expPayer, setExpPayer] = useState("")
  const [settle, setSettle] = useState({ from: "", to: "", amount: "" })
  const [showSettings, setShowSettings] = useState(false)
  const [showInvite, setShowInvite] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [pendingSwitch, setPendingSwitch] = useState<{ input: ClaimInput; label: string } | null>(null)
  // Post-create category prompt: when Wrapped is enabled (the fun_leaderboard
  // setting), ask for a category after an expense is created. The expense is
  // already saved; the prompt only sets its category. Skip (button or backdrop)
  // leaves it uncategorized.
  const [categoryPrompt, setCategoryPrompt] = useState<string | null>(null)

  const wrappedLive = !!data?.fun
  const { tab, setTab, wrappedUnread } = useTabMemory<"expenses" | "owed" | "youowe" | "fun" | "history">(
    token,
    ["expenses", "owed", "youowe", "fun", "history"],
    "owed",
    wrappedLive
  )

  // "How to pay you?" prompt: once per user (global flag), for anyone who
  // joined (have a claim) or the trip has ended, when their Payment Method
  // is empty. No sign-in gate — friction-free. Must run before the early
  // returns so hook order stays stable.
  const [showPaymentPrompt, setShowPaymentPrompt] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<{ id: string; label: string } | null>(null)
  const [deleting, setDeleting] = useState(false)
  useEffect(() => {
    if (!data || !data.me) {
      return
    }
    if (paymentHasInfo(data.me.payment)) {
      return
    }
    if (paymentPromptSeen()) {
      return
    }
    setShowPaymentPrompt(true)
  }, [data])

  if (needsPassword) {
    return (
      <>
        <PageHead title="Locked trip" back={HOME} />
        <div className="card">
          <p className="muted">This trip needs its password.</p>
          <div className="inline-row">
            <input
              type="password"
              value={password}
              placeholder="Trip password"
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && document.getElementById("pwgo")?.click()}
            />
            <button
              type="button"
              id="pwgo"
              className="primary"
              onClick={async () => {
                const r = await actions.unlock(password)
                if (r === "bad") {
                  setPwErr("Wrong password")
                } else if (r === "offline") {
                  setPwErr("Couldn’t open the trip. Check your connection and try again.")
                } else if (r === "wait") {
                  setPwErr("Too many tries — wait a bit before trying again")
                }
              }}
            >
              Open
            </button>
          </div>
          {pwErr && <div className="error">{pwErr}</div>}
        </div>
      </>
    )
  }

  if (!data) {
    return vm.loadError ? (
      <div className="card">
        <p className="error" role="alert">
          {vm.loadError}
        </p>
        <button type="button" onClick={() => void vm.load()}>
          Try again
        </button>
      </div>
    ) : (
      <div className="card skeleton-card" aria-busy="true" aria-label="Loading trip">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line" />
        <div className="skeleton-line skeleton-short" />
      </div>
    )
  }
  const t = data.trip
  const currencies = config?.currencies ?? []

  const me = data.me
  const readOnly = data.access === "view"
  const markPaid = async (p: { from: string; to: string; amount: number }) => {
    try {
      await actions.settle({
        from_member: p.from,
        to_member: p.to,
        amount_minor: Math.round(p.amount * 10 ** decimals(t.settle_currency)),
      })
      showSnack(`Marked ${fmtUnits(p.amount, t.settle_currency)} paid`)
    } catch (error) {
      showSnack(describeError(error))
      throw error
    }
  }

  // ---------- who are you ----------
  // Journey viewers (readOnly) get the claim card on top and the trip below;
  // everyone else must pick a name before seeing content. The same card
  // doubles as the "switch who I am" picker once a member is claimed.
  const meMember = me ? data.members.find((m) => m.id === me.id) : null
  const draftActive = !!(expName.trim() || expTotal || settle.from || settle.to || settle.amount)
  const requestSwitch = (input: ClaimInput, label: string) =>
    me ? setPendingSwitch({ input, label }) : actions.claim(input)
  const switchModal = pendingSwitch && me && (
    <Modal
      title={
        <>
          Switch from {me.name} to {pendingSwitch.label}?
        </>
      }
      onClose={() => setPendingSwitch(null)}
    >
      {meMember?.used && (
        <p className="warn">
          Expenses and payments recorded under {me.name} stay attributed to {me.name}.
        </p>
      )}
      {draftActive && <p className="warn">Anything typed but not saved will be discarded.</p>}
      <div className="modal-btns">
        <button type="button" onClick={() => setPendingSwitch(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="primary"
          onClick={async () => {
            const p = pendingSwitch
            setPendingSwitch(null)
            await actions.claim(p.input)
            setSwitching(false)
            setExpName("")
            setExpTotal("")
            setExpPayer("")
            setSettle({ from: "", to: "", amount: "" })
          }}
        >
          Switch
        </button>
      </div>
    </Modal>
  )

  const claimProps = {
    data,
    readOnly,
    requestSwitch,
    load,
    reloadMe,
  }

  if (!me && !readOnly) {
    return (
      <>
        <PageHead title={t.name} back={HOME} />
        <ClaimCard {...claimProps} />
      </>
    )
  }

  if (switching && me) {
    return (
      <>
        <PageHead title={t.name} back={HOME} />
        <ClaimCard {...claimProps} switching onCancel={() => setSwitching(false)} />
        {switchModal}
      </>
    )
  }

  const inviteUrl = `${location.origin}${BASE}/#/t/${token}${t.password ? `?pw=${encodeURIComponent(t.password)}` : ""}`

  const createExpense = async () => {
    const name = expName.trim()
    if (!name || !expTotal) {
      return
    }
    const cur = expCur ?? t.trip_currency
    const r = await actions.createExpense({
      name,
      total_minor: toMinor(expTotal, cur),
      currency: cur,
      payer_member_id: expPayer || me?.id,
    })
    showSnack(`Added ${name} · ${fmt(toMinor(expTotal, cur), cur)}`)
    setExpName("")
    setExpTotal("")
    setShowAddExpense(false)
    if (t.fun_leaderboard) {
      // Keep the trip page mounted until the prompt is answered — the prompt
      // must not render on the page we'd otherwise navigate to.
      setCategoryPrompt(r.id)
    } else {
      location.hash = `#/t/${token}/e/${r.id}`
    }
  }

  return (
    <>
      <div className="hero">
        <PageHead back={HOME}>
          {!readOnly && (
            <>
              <button type="button" className="link" onClick={() => setShowInvite(!showInvite)}>
                Invite
              </button>
              <button type="button" className="link" onClick={() => setShowSettings(!showSettings)}>
                Settings
              </button>
            </>
          )}
        </PageHead>
        <HeaderTag
          title={t.name}
          dates={t.start_date && t.end_date ? fmtDayRange(t.start_date, t.end_date) : undefined}
          route={{
            from: t.trip_currency,
            to: t.settle_currency,
            caption:
              t.trip_currency === t.settle_currency
                ? `Spend and settle up in ${t.settle_currency}`
                : `Spend in ${t.trip_currency}, settle up in ${t.settle_currency}`,
          }}
        >
          {me && (
            <div className="inline-row">
              <SelfChip name={me.name} linked={me.linked} crown={me.id === data.creator_id} />
              <button type="button" className="link" onClick={() => setSwitching(true)}>
                Not you?
              </button>
              {!me.linked && (
                <SignInButton
                  label="Sign in to lock"
                  onSignedIn={() => {
                    reloadMe()
                    void load()
                  }}
                />
              )}
            </div>
          )}
          <TripDetails data={data} />
        </HeaderTag>
      </div>

      {readOnly && !me && <ClaimCard {...claimProps} />}

      {showInvite && (
        <Modal title="Invite" onClose={() => setShowInvite(false)}>
          <ShareLink url={inviteUrl} note="Anyone with this link can join — keep it private." />
        </Modal>
      )}

      {showSettings && (
        <Settings
          data={data}
          actions={actions}
          account={account}
          onSwitch={(id, name) => requestSwitch({ member_id: id }, name)}
          onClose={() => setShowSettings(false)}
          reloadMe={reloadMe}
        />
      )}
      {switchModal}
      {showPaymentPrompt && data.me && (
        <PaymentPromptModal
          initial={data.me.payment}
          onClose={() => {
            setShowPaymentPrompt(false)
            markPaymentPromptSeen()
          }}
          onSaved={() => {
            setShowPaymentPrompt(false)
            markPaymentPromptSeen()
            reloadMe()
          }}
          onSave={(p) => actions.savePayment(p)}
        />
      )}
      {categoryPrompt && (
        <Modal
          title="Expense category"
          onClose={() => {
            setCategoryPrompt(null)
            location.hash = `#/t/${token}/e/${categoryPrompt}`
          }}
        >
          <p className="muted">Categories feed Trip Wrapped. You can add one later.</p>
          <div className="inline-row" style={{ flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
            {Object.entries(CATEGORIES).map(([cat, emoji]) => (
              <button
                type="button"
                key={cat}
                className="member-chip"
                onClick={async () => {
                  const id = categoryPrompt
                  setCategoryPrompt(null)
                  await actions.patchExpense(id, { category: cat })
                  location.hash = `#/t/${token}/e/${id}`
                }}
              >
                {emoji} {cat}
              </button>
            ))}
          </div>
          <div className="modal-btns">
            <button
              type="button"
              className="link"
              onClick={() => {
                setCategoryPrompt(null)
                location.hash = `#/t/${token}/e/${categoryPrompt}`
              }}
            >
              Skip
            </button>
          </div>
        </Modal>
      )}
      <Tabs
        value={tab}
        onChange={setTab}
        highlight={wrappedUnread ? "fun" : undefined}
        tabs={[
          ["expenses", "Expenses"],
          ["owed", "Owed to you"],
          ["youowe", "You owe"],
          ...(wrappedLive ? [["fun", "Wrapped"] as const] : []),
          ["history", "History"],
        ]}
      />
      {(tab === "owed" || tab === "youowe") &&
        (() => {
          const oweYou = data.balances.filter((p) => p.to === me?.id)
          const youOwe = data.balances.filter((p) => p.from === me?.id)
          const others = data.balances.filter((p) => p.from !== me?.id && p.to !== me?.id)
          const totalOwed = oweYou.reduce((sum, p) => sum + p.amount, 0)
          const visibleSettlements = me
            ? data.settlements.filter((s) => s.from_member === me.id || s.to_member === me.id)
            : data.settlements
          return (
            <div className="card">
              {data.no_rate_count > 0 && (
                <p className="warn" style={{ marginTop: 0 }}>
                  {data.no_rate_count === 1
                    ? "1 expense has no exchange rate and is excluded from balances."
                    : `${data.no_rate_count} expenses have no exchange rate and are excluded from balances.`}
                </p>
              )}
              {data.unfinished_count > 0 && (
                <p className="warn" style={{ marginTop: 0 }}>
                  {data.unfinished_count === 1
                    ? "Finish splitting 1 expense before settling."
                    : `Finish splitting ${data.unfinished_count} expenses before settling.`}{" "}
                  <button type="button" className="link" onClick={() => setTab("expenses")}>
                    Finish splitting →
                  </button>
                </p>
              )}
              {!me && (
                <p className="muted">You haven&apos;t picked your name yet — showing everyone&apos;s balances.</p>
              )}
              {tab === "owed" &&
                me &&
                (oweYou.length === 0 ? (
                  <p className="empty">
                    {data.settlements.length > 0 ? "All square — nice trip!" : "Nobody owes you a thing."}
                  </p>
                ) : (
                  <>
                    <p className="owe-summary">
                      You&apos;re owed <b className="net-pos">{fmtUnits(totalOwed, t.settle_currency)}</b> from{" "}
                      {oweYou.length} {oweYou.length === 1 ? "person" : "people"}
                    </p>
                    <div className="owe-grid">
                      {oweYou.map((p) => (
                        <Owe
                          key={p.from}
                          p={p}
                          dir="in"
                          data={data}
                          readOnly={readOnly}
                          markPaid={markPaid}
                          onDetail={actions.detailView}
                        />
                      ))}
                    </div>
                  </>
                ))}

              {tab === "youowe" &&
                me &&
                (youOwe.length === 0 ? (
                  <p className="empty">You&apos;re all square. Go get a snack.</p>
                ) : (
                  <div className="owe-grid">
                    {youOwe.map((p) => (
                      <Owe
                        key={p.to}
                        p={p}
                        dir="out"
                        data={data}
                        readOnly={readOnly}
                        markPaid={markPaid}
                        onDetail={actions.detailView}
                      />
                    ))}
                  </div>
                ))}

              {(tab === "owed" || !me) &&
                (others.length > 0 ? (
                  <details className="expand">
                    <summary>Other pairs</summary>
                    {others.map((p) => (
                      <div key={p.from + p.to} className="list-row muted">
                        <span>
                          {memberName(data.members, p.from)} owes {memberName(data.members, p.to)}
                        </span>
                        <span>{fmtUnits(p.amount, t.settle_currency)}</span>
                      </div>
                    ))}
                  </details>
                ) : !me ? (
                  <p className="empty">No balances yet.</p>
                ) : null)}

              {visibleSettlements.length > 0 && (
                <>
                  <h2 style={{ marginTop: 16 }}>Recorded payments</h2>
                  {visibleSettlements.map((s) => {
                    const label = `${memberName(data.members, s.from_member)} paid ${memberName(data.members, s.to_member)} ${fmt(s.amount_minor, t.settle_currency)}`
                    return (
                      <div key={s.id} className="list-row muted">
                        <span>
                          {memberName(data.members, s.from_member)} paid {memberName(data.members, s.to_member)}
                        </span>
                        <span>
                          {fmt(s.amount_minor, t.settle_currency)}
                          {!readOnly && (
                            <button
                              type="button"
                              className="link danger"
                              aria-label={`Delete payment: ${label}`}
                              onClick={() => setPendingDelete({ id: s.id, label })}
                            >
                              <Icon name="close" />
                            </button>
                          )}
                        </span>
                      </div>
                    )
                  })}
                </>
              )}
              {pendingDelete && (
                <Modal title="Delete payment?" onClose={() => !deleting && setPendingDelete(null)}>
                  <p>Remove {pendingDelete.label}?</p>
                  <div className="modal-actions">
                    <button
                      type="button"
                      className="secondary"
                      disabled={deleting}
                      onClick={() => setPendingDelete(null)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="danger"
                      disabled={deleting}
                      onClick={async () => {
                        setDeleting(true)
                        try {
                          await actions.deleteSettlement(pendingDelete.id)
                          showSnack("Payment removed")
                          setPendingDelete(null)
                        } catch (error) {
                          showSnack(describeError(error))
                        } finally {
                          setDeleting(false)
                        }
                      }}
                    >
                      {deleting ? "Removing…" : "Delete"}
                    </button>
                  </div>
                </Modal>
              )}

              {tab === "youowe" && !readOnly && (
                <SettleCard
                  data={data}
                  settle={settle}
                  setSettle={setSettle}
                  record={async (p) => {
                    await actions.settle({
                      from_member: p.from,
                      to_member: p.to,
                      amount_minor: toMinor(p.amount, t.settle_currency),
                    })
                  }}
                />
              )}
            </div>
          )
        })()}

      {tab === "fun" && data.fun && (
        <Awards
          title="Trip Wrapped"
          scope="trip"
          board={data.fun}
          currency={t.settle_currency}
          awardPrivacy={
            me && !readOnly ? { token, hidden: me.opted_out_fun, onHide: () => actions.optOutFun(me.id) } : undefined
          }
        />
      )}

      {tab === "history" && <HistoryCard trip={token} />}

      {tab === "expenses" && (
        <>
          <div className="card">
            {(showAllExpenses ? data.expenses : data.expenses.slice(0, 3)).map((e) => (
              <ExpenseListRow
                key={e.id}
                expense={e}
                members={data.members}
                href={`#/t/${token}/e/${e.id}`}
                label={e.category ? `${CATEGORIES[e.category] ?? ""} ${e.name}` : e.name}
              >
                <span className="amt">{fmt(e.total_minor, e.currency)}</span>{" "}
                {e.over ? (
                  <span className="badge badge-unassigned">Over by {fmt(-e.unassigned_minor, e.currency)}</span>
                ) : e.unassigned_minor > 0 ? (
                  <span className="badge badge-unassigned">{fmt(e.unassigned_minor, e.currency)} unassigned</span>
                ) : null}
                {e.rate === null && e.currency !== t.settle_currency && (
                  <span className="badge badge-unassigned" title="Not counted in balances">
                    No rate
                  </span>
                )}
                {e.paid_out ? (
                  <span className="badge badge-done">Paid</span>
                ) : (
                  (e.paid_count ?? 0) > 0 && (
                    <span className="badge badge-done">
                      {e.paid_count}/{e.share_count} paid
                    </span>
                  )
                )}
              </ExpenseListRow>
            ))}
            {data.expenses.length === 0 && (
              <p className="empty">{readOnly ? "No expenses yet." : "No expenses yet. Who paid first?"}</p>
            )}
            {data.expenses.length > 3 && (
              <button type="button" className="link show-more" onClick={() => setShowAllExpenses(!showAllExpenses)}>
                {showAllExpenses ? "Show fewer" : `Show all ${data.expenses.length} expenses`}
              </button>
            )}
          </div>
        </>
      )}
      {!readOnly && tab !== "fun" && (
        <button type="button" className="primary big-cta" onClick={() => setShowAddExpense(true)}>
          Add expense
        </button>
      )}
      {showAddExpense && (
        <Modal title="Add expense" onClose={() => setShowAddExpense(false)}>
          <div className="field">
            <label className="field-label" htmlFor="add-expense-name">
              Expense name
            </label>
            <input
              id="add-expense-name"
              className="full-width"
              autoFocus
              value={expName}
              placeholder="e.g. Night market"
              onChange={(e) => setExpName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && createExpense()}
            />
          </div>
          <div className="inline-row">
            <div className="field">
              <label className="field-label" htmlFor="add-expense-total">
                Total
              </label>
              <input
                id="add-expense-total"
                className="amount"
                value={expTotal}
                placeholder="0.00"
                inputMode="decimal"
                onChange={(e) => setExpTotal(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && createExpense()}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="add-expense-currency">
                Currency
              </label>
              <CurrencyPicker
                id="add-expense-currency"
                value={expCur ?? t.trip_currency}
                options={currencies}
                onChange={setExpCur}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="add-expense-payer">
                Paid by
              </label>
              <select id="add-expense-payer" value={expPayer || me?.id} onChange={(e) => setExpPayer(e.target.value)}>
                <option value={me?.id}>{me?.name} (you)</option>
                {data.members
                  .filter((m) => m.id !== me?.id)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>
          <div className="modal-btns">
            <button type="button" onClick={() => setShowAddExpense(false)}>
              Cancel
            </button>
            <button type="button" className="primary" onClick={createExpense} disabled={!expName.trim() || !expTotal}>
              Add expense
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
