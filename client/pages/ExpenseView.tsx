import React, { useEffect, useState } from "react"
import { CurrencyPicker } from "../components/CurrencyPicker.tsx"
import { Icon } from "../components/Icon.tsx"
import { PageHead } from "../components/PageHead.tsx"
import { showSnack } from "../components/Snack.tsx"
import { useExpense } from "../hooks/useExpense.ts"
import type { ExpensePatch } from "../services/api.ts"
import { api, describeError, isApiError } from "../services/api.ts"
import { CATEGORIES, CURRENCY_COUNTRIES, decimals, fmt, toMinor } from "../utils/format.ts"

const PIE = ["var(--pie-1)", "var(--pie-2)", "var(--pie-3)", "var(--pie-4)", "var(--pie-5)", "var(--pie-6)"]
function Pie({ slices, total }: { slices: { label: string; value: number; i: number }[]; total: number }) {
  const R = 60,
    C = 70
  let angle = -Math.PI / 2
  const unassigned = Math.max(0, total - slices.reduce((a, s) => a + s.value, 0))
  const all = [...slices, { label: "Unassigned", value: unassigned, i: -1 }]
  const sum = all.reduce((a, s) => a + s.value, 0)
  if (sum <= 0) {
    return null
  }
  return (
    <svg className="pie" viewBox="0 0 140 140" width="140" height="140">
      {all.map((s) => {
        const frac = s.value / sum
        const a2 = angle + frac * Math.PI * 2
        const large = frac > 0.5 ? 1 : 0
        const x1 = C + R * Math.cos(angle),
          y1 = C + R * Math.sin(angle)
        const x2 = C + R * Math.cos(a2),
          y2 = C + R * Math.sin(a2)
        const fill = s.i === -1 ? "var(--border)" : PIE[s.i % PIE.length]
        const d =
          frac >= 0.9999
            ? `M ${C} ${C - R} A ${R} ${R} 0 1 1 ${C - 0.01} ${C - R}`
            : `M ${C} ${C} L ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} Z`
        angle = a2
        return (
          <path key={s.label + s.i} d={d} fill={fill} stroke="var(--surface)" strokeWidth={2} strokeLinejoin="round">
            <title>{s.label}</title>
          </path>
        )
      })}
    </svg>
  )
}

function PieLegend({
  slices,
  unassigned,
  currency,
}: {
  slices: { label: string; value: number; i: number }[]
  unassigned: number
  currency: string
}) {
  return (
    <div className="pie-legend">
      {slices.map((s) => (
        <React.Fragment key={s.label + s.i}>
          <span>
            <span className="swatch" style={{ background: PIE[s.i % PIE.length] }} />
            {s.label}
          </span>
          <span className="amt">{fmt(s.value, currency)}</span>
        </React.Fragment>
      ))}
      {unassigned > 0 && (
        <>
          <span>
            <span className="swatch" style={{ background: "var(--border)" }} />
            Unassigned
          </span>
          <span className="amt warn">{fmt(unassigned, currency)}</span>
        </>
      )}
    </div>
  )
}

function ItemSharers({
  members,
  sharers,
  onChange,
}: {
  members: { id: string; name: string }[]
  sharers: string[]
  onChange: (sharers: string[]) => void
}) {
  return (
    <fieldset className="plain-fieldset">
      <legend>Split this item with</legend>
      <div className="sharer-checks">
        {members.map((m) => (
          <label key={m.id} className="member-chip">
            <input
              type="checkbox"
              checked={sharers.includes(m.id)}
              onChange={(ev) => onChange(ev.target.checked ? [...sharers, m.id] : sharers.filter((id) => id !== m.id))}
            />
            <span>{m.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function ExpenseView({
  token,
  expenseId,
  journeyToken,
}: {
  token: string
  expenseId: string
  journeyToken?: string
}) {
  const { data, load, loadError, actions } = useExpense(token, expenseId, journeyToken ?? null)
  const [itemDraft, setItemDraft] = useState({ name: "", price: "", sharers: [] as string[] })
  const [journeyName, setJourneyName] = useState("")
  const [journeyOpening, setJourneyOpening] = useState(false)
  const [journeyOpened, setJourneyOpened] = useState(false)
  const [journeyOpenError, setJourneyOpenError] = useState("")

  // When opened from a journey, the back link points to the journey — fetch its
  // name for the label (the expense payload only carries the trip, not the
  // journey).
  useEffect(() => {
    if (!journeyToken) {
      return
    }
    void api
      .call("GET /api/journeys/:journey", { journey: journeyToken })
      .then((j) => setJourneyName(j.journey.name))
      .catch(() => setJourneyName("journey"))
  }, [journeyToken])

  const backHash = journeyToken ? `#/j/${journeyToken}` : `#/t/${token}`

  const back = { href: backHash, label: journeyToken ? journeyName || "journey" : (data?.trip.name ?? "trip") }

  if (!data) {
    if (!loadError) {
      return <p className="muted">Loading…</p>
    }
    const canOpenReadOnly = journeyToken && !journeyOpened && isApiError(loadError, "password_required")
    return (
      <>
        <PageHead title="Expense" back={back} />
        <div className="card">
          <p>
            {canOpenReadOnly
              ? "Open the Journey for read-only access to this expense and the other Trips in it."
              : describeError(loadError)}
          </p>
          {canOpenReadOnly && (
            <button
              type="button"
              className="primary"
              disabled={journeyOpening}
              onClick={async () => {
                setJourneyOpening(true)
                setJourneyOpenError("")
                try {
                  await api.call("POST /api/journeys/:journey/join", { journey: journeyToken })
                  setJourneyOpened(true)
                  await load()
                } catch (error) {
                  setJourneyOpenError(describeError(error))
                } finally {
                  setJourneyOpening(false)
                }
              }}
            >
              {journeyOpening ? "Opening…" : "Open expense read-only"}
            </button>
          )}
          {journeyOpenError && <p role="alert">{journeyOpenError}</p>}
        </div>
      </>
    )
  }
  const e = data.expense
  const t = data.trip
  const dec = decimals(e.currency)
  const readOnly = data.access === "view"
  const participants = e.participants ?? []
  const items = e.items ?? []
  const photos = e.photos ?? []
  const payerName = data.members.find((m) => m.id === e.payer_member_id)?.name
  const canMarkAllPaid = !readOnly && !!data.me && data.me === e.payer_member_id
  const canTogglePaid = (memberId: string) => canMarkAllPaid || (!readOnly && data.me === memberId)
  // no Share is longer than the Total, so its digits size the amount column
  const amountChars = { "--amount-ch": (e.total_minor / 10 ** dec).toFixed(dec).length } as React.CSSProperties
  // the payer's own share is never "paid back", so their row has no paid control
  const showPaid = participants.some((p) => p.member_id !== e.payer_member_id && (p.paid || canTogglePaid(p.member_id)))
  // inline field edits have no local error slot; a failed save surfaces as an error snack
  const patch = (b: ExpensePatch) =>
    actions.patch(b).catch((error: unknown) => showSnack(describeError(error), { kind: "error" }))
  const slices = (e.effective_shares ?? [])
    .filter((s) => (s.minor ?? 0) > 0)
    .map((s, i) => ({
      member_id: s.member_id,
      label: data.members.find((m) => m.id === s.member_id)?.name ?? "?",
      value: s.minor!,
      i,
    }))

  return (
    <>
      <PageHead
        title={
          <>
            {e.category && `${CATEGORIES[e.category] ?? ""} `}
            {e.name}
          </>
        }
        back={back}
      />
      <fieldset className="plain-fieldset expense-page" disabled={readOnly}>
        <details className="card">
          <summary>
            <span className="expense-summary">
              <span className="amt">{fmt(e.total_minor, e.currency)}</span>
              <span className="muted">{payerName ? `Paid by ${payerName}` : "No payer yet"}</span>
            </span>
            <span className="muted">{readOnly ? "Details" : "Edit"}</span>
          </summary>
          <div className="card-body">
            <div className="inline-row">
              <div className="field" style={{ flex: 1 }}>
                <label className="field-label" htmlFor="expense-name">
                  Name
                </label>
                <input
                  id="expense-name"
                  className="full-width"
                  defaultValue={e.name}
                  key={e.name}
                  onBlur={(ev) => ev.target.value !== e.name && patch({ name: ev.target.value })}
                />
              </div>
            </div>
            <div className="expense-fields">
              <div className="field">
                <label className="field-label" htmlFor="expense-total">
                  Total
                </label>
                <MoneyField
                  id="expense-total"
                  code={e.currency}
                  minor={e.total_minor}
                  onCommit={(v) => patch({ total_minor: v })}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="expense-currency">
                  Currency
                </label>
                <CurrencyField id="expense-currency" value={e.currency} onCommit={(c) => patch({ currency: c })} />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="expense-payer">
                  Paid by
                </label>
                <select
                  id="expense-payer"
                  value={e.payer_member_id ?? ""}
                  onChange={(ev) => patch({ payer_member_id: ev.target.value || null })}
                >
                  <option value="">—</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="field-label" htmlFor="expense-category">
                  Category
                </label>
                <select
                  id="expense-category"
                  value={e.category ?? ""}
                  onChange={(ev) => patch({ category: ev.target.value || null })}
                >
                  <option value="">—</option>
                  {Object.entries(CATEGORIES).map(([c, emoji]) => (
                    <option key={c} value={c}>
                      {emoji} {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {e.currency !== t.settle_currency && (
              <p className="muted">
                {e.rate ? `Locked rate: 1 ${e.currency} = ${e.rate} ${t.settle_currency}` : "No exchange rate"}
                {e.rate_timestamp && ` · ${new Date(e.rate_timestamp).toLocaleString()}`}
              </p>
            )}
          </div>
        </details>

        <section className="card" aria-labelledby="expense-split">
          <div className="section-head">
            <h2 id="expense-split">{participants.length > 1 ? `Split ${participants.length} ways` : "Split"}</h2>
            {canMarkAllPaid && (
              <button
                type="button"
                className="link"
                aria-label={e.paid_out ? "Undo paid-out status" : undefined}
                onClick={() => patch({ paid_out: !e.paid_out })}
              >
                {e.paid_out ? "Undo" : "Mark all paid"}
              </button>
            )}
          </div>
          {e.paid_out && <p className="muted split-note">Paid out · Excluded from balances</p>}
          {data.members.map((m) => {
            const p = participants.find((x) => x.member_id === m.id)
            const isPayer = m.id === e.payer_member_id
            const slice = slices.find((s) => s.member_id === m.id)
            return (
              <div key={m.id} className="split-row" style={amountChars}>
                <label className={p ? "split-name" : "split-name split-out"}>
                  <input
                    type="checkbox"
                    checked={!!p}
                    onChange={async (ev) => {
                      await actions.setParticipant(m.id, ev.target.checked)
                    }}
                  />
                  {/* the same colour as this Member's slice in the breakdown */}
                  <span
                    className="split-dot"
                    style={{ background: slice ? PIE[slice.i % PIE.length] : "var(--border)" }}
                  />
                  <span>
                    {m.name}
                    {isPayer && <span className="pill"> (payer)</span>}
                  </span>
                </label>
                {p && (
                  <input
                    aria-label={`Share for ${m.name}`}
                    className="amount"
                    inputMode="decimal"
                    defaultValue={p.share_minor === null ? "" : (p.share_minor / 10 ** dec).toFixed(dec)}
                    key={String(p.share_minor)}
                    placeholder={
                      p.share_minor === null
                        ? ((e.effective_shares?.find((s) => s.member_id === m.id)?.minor ?? 0) / 10 ** dec).toFixed(dec)
                        : "0"
                    }
                    onBlur={async (ev) => {
                      const v = ev.target.value
                      const share = v === "" ? null : toMinor(v, e.currency)
                      // tabbing through must not log a Change
                      if (share !== p.share_minor) {
                        await actions.setShare(m.id, share)
                      }
                    }}
                  />
                )}
                {/* the slot stays when empty so every amount shares one column */}
                {p && showPaid && (
                  <span className="paid-slot">
                    {!isPayer && canTogglePaid(m.id) ? (
                      <button
                        type="button"
                        className={`link paid-chip${p.paid ? " on" : ""}`}
                        aria-label={p.paid ? `Paid: ${m.name}. Undo` : `Mark paid: ${m.name}`}
                        onClick={async () => {
                          await actions.setPaid(m.id, !p.paid)
                        }}
                      >
                        {p.paid ? (
                          <>
                            <Icon name="check" /> Paid
                          </>
                        ) : (
                          "Mark paid"
                        )}
                      </button>
                    ) : (
                      !isPayer && !!p.paid && <span className="paid-chip on">Paid</span>
                    )}
                  </span>
                )}
              </div>
            )
          })}
          {e.over && <p className="error split-note">Over by {fmt(-e.unassigned_minor, e.currency)}</p>}
          {e.unassigned_minor > 0 && (
            <div className="split-rest">
              <span className="error">{fmt(e.unassigned_minor, e.currency)} unassigned</span>
              {!readOnly && (
                <span className="split-rest-actions">
                  <button
                    type="button"
                    onClick={async () => {
                      await actions.split({ type: "equal_rest" })
                    }}
                  >
                    Split equally
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await actions.split({ type: "proportional" })
                    }}
                  >
                    Split proportionally
                  </button>
                </span>
              )}
            </div>
          )}

          <details className="expand">
            <summary>Split breakdown</summary>
            <div className="split-card">
              <Pie slices={slices} total={e.total_minor} />
              <PieLegend slices={slices} unassigned={Math.max(0, e.unassigned_minor)} currency={e.currency} />
            </div>
          </details>

          {items.length > 0 && <h3>Items</h3>}
          {items.map((it) => (
            <div key={it.id} className="expense-item">
              <div className="expense-item-fields">
                <input
                  aria-label="Item name"
                  defaultValue={it.name}
                  key={it.id + "n"}
                  onBlur={async (ev) =>
                    ev.target.value !== it.name && (await actions.patchItem(it.id, { name: ev.target.value }))
                  }
                />
                <input
                  aria-label="Price"
                  className="amount"
                  inputMode="decimal"
                  defaultValue={(it.price_minor / 10 ** dec).toFixed(dec)}
                  key={it.id + "p"}
                  onBlur={async (ev) => {
                    await actions.patchItem(it.id, { price_minor: toMinor(ev.target.value, e.currency) })
                  }}
                />
                <button
                  type="button"
                  aria-label={`Remove ${it.name}`}
                  className="link danger"
                  onClick={() => {
                    if (confirm(`Remove "${it.name}"? Everyone's split will be recalculated.`)) {
                      void actions.deleteItem(it.id)
                    }
                  }}
                >
                  <Icon name="close" />
                </button>
              </div>
              <ItemSharers
                members={data.members}
                sharers={it.sharers}
                onChange={(sharers) => actions.patchItem(it.id, { sharers })}
              />
            </div>
          ))}
          {!readOnly && (
            <details className="expand">
              <summary>Add an item</summary>
              <div className="expense-item-fields">
                <input
                  aria-label="Item name"
                  placeholder="Item name"
                  value={itemDraft.name}
                  onChange={(ev) => setItemDraft({ ...itemDraft, name: ev.target.value })}
                />
                <input
                  aria-label="Price"
                  className="amount"
                  inputMode="decimal"
                  placeholder="Price"
                  value={itemDraft.price}
                  onChange={(ev) => setItemDraft({ ...itemDraft, price: ev.target.value })}
                />
              </div>
              <ItemSharers
                members={data.members}
                sharers={itemDraft.sharers}
                onChange={(sharers) => setItemDraft({ ...itemDraft, sharers })}
              />
              <button
                type="button"
                className="primary"
                disabled={!itemDraft.name.trim() || !itemDraft.price}
                onClick={async () => {
                  await actions.addItem({
                    name: itemDraft.name.trim(),
                    price_minor: toMinor(itemDraft.price, e.currency),
                    sharers: itemDraft.sharers,
                  })
                  setItemDraft({ name: "", price: "", sharers: [] })
                }}
              >
                Add item
              </button>
            </details>
          )}
        </section>

        <section className="card" aria-labelledby="expense-photos">
          <div className="section-head">
            <h2 id="expense-photos">Photos</h2>
            {readOnly ? (
              photos.length === 0 && <span className="muted">None yet</span>
            ) : (
              <label className="photo-add">
                Add photo
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={async (ev) => {
                    const f = ev.target.files?.[0]
                    ev.target.value = ""
                    if (!f) {
                      return
                    }
                    await actions.addPhoto(f)
                  }}
                />
              </label>
            )}
          </div>
          {photos.length > 0 && (
            <div className="photo-grid">
              {photos.map((id) => (
                <div key={id} className="photo-cell">
                  <a href={api.href("GET /api/photos/:photo", { photo: id })} target="_blank" rel="noreferrer">
                    <img src={api.href("GET /api/photos/:photo", { photo: id })} alt="expense photo" />
                  </a>
                  <button
                    type="button"
                    className="link danger photo-del"
                    aria-label="Delete photo"
                    onClick={async () => {
                      await actions.deletePhoto(id)
                    }}
                  >
                    <Icon name="close" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </fieldset>

      {data.access === "edit" && (
        <button
          type="button"
          className="link danger expense-delete"
          onClick={async () => {
            if (!confirm(`Delete "${e.name}"? This cannot be undone.`)) {
              return
            }
            await actions.destroy()
            location.hash = backHash
          }}
        >
          Delete expense
        </button>
      )}
    </>
  )
}

function MoneyField({
  id,
  code,
  minor,
  onCommit,
}: {
  id?: string
  code: string
  minor: number
  onCommit: (v: number) => void
}) {
  const d = decimals(code)
  const [v, setV] = useState(String(minor / 10 ** d))
  useEffect(() => setV(String(minor / 10 ** d)), [minor, d])
  return (
    <input
      id={id}
      className="amount"
      inputMode="decimal"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onCommit(toMinor(v, code))}
    />
  )
}

const ALL_CURRENCIES = Object.keys(CURRENCY_COUNTRIES).sort()
function CurrencyField({ id, value, onCommit }: { id?: string; value: string; onCommit: (c: string) => void }) {
  return <CurrencyPicker id={id} value={value} options={ALL_CURRENCIES} onChange={onCommit} />
}
