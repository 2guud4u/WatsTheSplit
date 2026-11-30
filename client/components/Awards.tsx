import { type ReactNode, useId, useRef, useState } from "react"
import type { Award, FunBoard, TripReview } from "../services/api.ts"
import { CATEGORIES, fmtUnits } from "../utils/format.ts"

type Scope = "trip" | "journey"
type AwardPrivacy = { token: string; hidden: boolean; onHide: () => Promise<void> }
type RecapCard = { title: string; content: ReactNode; emoji?: string }

const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" })
const expenses = (count: number) => `${count} ${count === 1 ? "expense" : "expenses"}`

export function Awards({
  title,
  scope,
  board,
  currency,
  awardPrivacy,
}: {
  title: string
  scope: Scope
  board: FunBoard | null
  currency: string
  awardPrivacy?: AwardPrivacy
}) {
  const titleId = useId()
  const review = board?.review
  return (
    <section className="card wrapped" aria-labelledby={titleId}>
      <header className="wrapped-header">
        <h2 id={titleId}>
          <span aria-hidden="true">🎁</span> {title}
        </h2>
        {board && <Review title={title} board={board} />}
      </header>
      {awardPrivacy && <PrivacyAction {...awardPrivacy} scope={scope} />}
      <section className="wrapped-section">
        <h3>Overview</h3>
        {review ? (
          <>
            <SpendingSummary review={review} />
            <MissingRates count={review.missingRateCount} />
            <Highlights review={review} />
          </>
        ) : (
          <p>Spending figures aren’t available yet.</p>
        )}
      </section>
      <section className="wrapped-section">
        <h3>Awards</h3>
        {board && board.awards.length > 0 ? (
          <ul className="wrapped-awards" role="list">
            {board.awards.map((award) => (
              <li key={award.title}>
                <AwardCard award={award} />
              </li>
            ))}
          </ul>
        ) : (
          <p>No awards yet.</p>
        )}
      </section>
      <section className="wrapped-section">
        <h3>Details</h3>
        {review ? (
          <SpendingDetails review={review} currency={currency} people={scope === "journey" ? "People" : "Members"} />
        ) : (
          <p>No spending breakdown is available yet.</p>
        )}
      </section>
    </section>
  )
}

function PrivacyAction({ token, scope, hidden, onHide }: AwardPrivacy & { scope: Scope }) {
  const storageKey = `wts_award_privacy_dismissed_${scope}_${token}`
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(storageKey) === "1")
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)

  async function hide() {
    setSaving(true)
    setFailed(false)
    try {
      await onHide()
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={dismissed ? "wrapped-privacy-dismissed" : "wrapped-privacy"}>
      {!dismissed && <strong>Award privacy</strong>}
      <div className="inline-row">
        {!dismissed &&
          (hidden ? (
            <span>You’re hidden from awards.</span>
          ) : (
            <button type="button" disabled={saving} onClick={hide}>
              {saving ? "Hiding…" : "Hide me from awards"}
            </button>
          ))}
        <button
          type="button"
          className="link wrapped-privacy-toggle"
          aria-label={dismissed ? undefined : "Dismiss award privacy"}
          aria-expanded={!dismissed}
          onClick={() => {
            if (dismissed) localStorage.removeItem(storageKey)
            else localStorage.setItem(storageKey, "1")
            setDismissed(!dismissed)
          }}
        >
          {dismissed ? "Award privacy" : "Dismiss"}
        </button>
      </div>
      {!dismissed && failed && !hidden && <p role="alert">Couldn’t update award privacy. Please try again.</p>}
    </div>
  )
}

function SpendingSummary({ review }: { review: TripReview }) {
  if (review.expenseCount === 0) {
    return <p>{review.missingRateCount > 0 ? "No expenses could be converted yet." : "No expenses recorded yet."}</p>
  }
  return (
    <div className="wrapped-summary">
      <p>
        <strong>{review.total}</strong> in shares
      </p>
      <p>{expenses(review.expenseCount)} included</p>
    </div>
  )
}

function MissingRates({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <p className="wrapped-rate-note">
      {expenses(count)} not included in spending figures due to missing exchange rates.
    </p>
  )
}

function Day({ date }: { date: string }) {
  return <time dateTime={date}>{dayFormat.format(new Date(`${date}T00:00:00Z`))}</time>
}

function Highlights({ review }: { review: TripReview }) {
  if (!review.biggest && !review.biggestDay) return null
  return (
    <dl className="wrapped-facts">
      {review.biggest && (
        <div>
          <dt>Biggest single expense</dt>
          <dd>
            <strong>{review.biggest.name}</strong> · {review.biggest.total}
          </dd>
        </div>
      )}
      {review.biggestDay && (
        <div>
          <dt>Biggest day</dt>
          <dd>
            <strong>
              <Day date={review.biggestDay.date} />
            </strong>{" "}
            · {review.biggestDay.total}
          </dd>
        </div>
      )}
    </dl>
  )
}

function AwardCard({ award }: { award: Award }) {
  return (
    <div className="wrapped-award">
      <span className="wrapped-award-icon" aria-hidden="true">
        {award.emoji}
      </span>
      <div>
        <h4>{award.title}</h4>
        <p className="wrapped-award-recipient">{award.members.join(" + ") || "Whole group"}</p>
        <p>{award.detail}</p>
      </div>
    </div>
  )
}

function SpendingDetails({ review, currency, people }: { review: TripReview; currency: string; people: string }) {
  const { categories, daily, members } = review
  if (categories.length === 0 && daily.length === 0 && members.length === 0) {
    return <p>No spending breakdown is available yet.</p>
  }
  const tallest = (max: number, row: { units: number }) => Math.max(max, row.units)
  const categoryMax = categories.reduce(tallest, 0)
  const dailyMax = daily.reduce(tallest, 0)
  return (
    <div className="wrapped-details">
      {categories.length > 0 && (
        <div>
          <h4>Spending by category</h4>
          <ul className="wrapped-rows" role="list">
            {categories.map(({ cat, units }) => (
              <SpendRow key={cat} units={units} max={categoryMax} currency={currency}>
                <span aria-hidden="true">{CATEGORIES[cat] ?? "📦"}</span> {cat}
              </SpendRow>
            ))}
          </ul>
        </div>
      )}
      {daily.length > 0 && (
        <div>
          <h4>Daily spending</h4>
          <ul className="wrapped-rows" role="list">
            {daily.map(({ day, units }) => (
              <SpendRow key={day} units={units} max={dailyMax} currency={currency}>
                <Day date={day} />
              </SpendRow>
            ))}
          </ul>
        </div>
      )}
      {members.length > 0 && (
        <div>
          <h4>{people}</h4>
          <ul className="wrapped-rows wrapped-people" role="list">
            {members.map(({ name, consumed, covered, count }, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: The wire exposes display labels, which can repeat, not identities.
              <li key={`${name}-${i}`}>
                <strong>{name}</strong>
                <dl className="wrapped-facts">
                  <div>
                    <dt>Shares</dt>
                    <dd>{consumed}</dd>
                  </div>
                  <div>
                    <dt>Paid</dt>
                    <dd>{covered}</dd>
                  </div>
                </dl>
                <span>{expenses(count)} shared</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function SpendRow({
  children,
  units,
  max,
  currency,
}: {
  children: ReactNode
  units: number
  max: number
  currency: string
}) {
  return (
    <li className="wrapped-spend-row">
      <span>{children}</span>
      <strong>{fmtUnits(units, currency)}</strong>
      <span className="wrapped-bar" aria-hidden="true">
        <span style={{ width: `${max > 0 ? (Math.max(0, units) / max) * 100 : 0}%` }} />
      </span>
    </li>
  )
}

const awardSlideTitles = ["And the award goes to…", "Make room on the shelf", "One last trophy"]

function recapCards({ personal, review, awards }: FunBoard): RecapCard[] {
  const cards: RecapCard[] = []
  const featured = awards[0]
  const groupAward = featured ? { title: "Cue the applause", content: <AwardCard award={featured} /> } : null
  const groupHighlight =
    review && (review.biggest || review.biggestDay)
      ? { title: "Big-ticket moments", emoji: "✨", content: <Highlights review={review} /> }
      : null

  if (
    !personal ||
    !(personal.share || personal.paid || personal.count || personal.category || personal.day || personal.awards.length)
  ) {
    if (review && (review.expenseCount > 0 || groupHighlight || groupAward)) {
      cards.push({ title: "The group tab", emoji: "💰", content: <SpendingSummary review={review} /> })
    }
    if (groupHighlight) cards.push(groupHighlight)
    if (groupAward) cards.push(groupAward)
    return cards
  }

  cards.push({
    title: "Cue the receipts",
    emoji: "💸",
    content: (
      <>
        <dl className="wrapped-facts wrapped-reel-tally">
          <div>
            <dt>Your shares</dt>
            <dd>{personal.share ?? "None"}</dd>
          </div>
          <div>
            <dt>You paid</dt>
            <dd>{personal.paid ?? "None"}</dd>
          </div>
        </dl>
        {personal.count > 0 && (
          <p>
            You split <strong>{expenses(personal.count)}</strong>.
          </p>
        )}
      </>
    ),
  })
  if (personal.category) {
    cards.push({
      title: "Your spending MVP",
      emoji: CATEGORIES[personal.category.name] ?? "📦",
      content: (
        <>
          <p className="wrapped-reel-reveal">{personal.category.name}</p>
          <p>{personal.category.amount} of your shares went here.</p>
        </>
      ),
    })
  }
  if (personal.day) {
    cards.push({
      title: "One big spend day",
      emoji: "📅",
      content: (
        <>
          <p className="wrapped-reel-reveal">
            <Day date={personal.day.date} />
          </p>
          <p>{personal.day.total} in your shares that day.</p>
        </>
      ),
    })
  }
  if (personal.awards.length > 0) {
    for (const [index, title] of awardSlideTitles.entries()) {
      const award = personal.awards[index]
      if (!award) break
      cards.push({ title, content: <AwardCard award={award} /> })
    }
  } else if (groupAward) cards.push(groupAward)
  else if (groupHighlight) cards.push(groupHighlight)
  return cards
}

function Review({ title, board }: { title: string; board: FunBoard }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const play = useRef<HTMLButtonElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [step, setStep] = useState(0)
  const cards = recapCards(board)
  const index = Math.min(step, cards.length - 1)
  const card = cards[index]
  if (!card) return null
  const last = index === cards.length - 1
  const advance = () => {
    if (last) dialog.current?.close()
    else setStep(index + 1)
  }
  const back = () => {
    if (index === 0) return
    if (index === 1) next.current?.focus()
    setStep(index - 1)
  }
  return (
    <>
      <button
        ref={play}
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setStep(0)
          dialog.current?.showModal()
        }}
      >
        Play recap
      </button>
      <dialog
        className="wrapped-dialog"
        ref={dialog}
        aria-label={`${title} recap`}
        onClose={() => play.current?.focus()}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
          e.preventDefault()
          if (!e.repeat) (e.key === "ArrowLeft" ? back : advance)()
        }}
      >
        <div
          className="wrapped-progress"
          role="progressbar"
          aria-label="Recap progress"
          aria-valuenow={index + 1}
          aria-valuemin={0}
          aria-valuemax={cards.length}
          aria-valuetext={`${index + 1} of ${cards.length}`}
        >
          {cards.map(({ title }, i) => (
            <span key={title} className={i === index ? "current" : i < index ? "seen" : undefined} />
          ))}
        </div>
        <div className="wrapped-reel-card">
          <button
            className="wrapped-reel-close"
            type="button"
            aria-label="Close recap"
            onClick={() => dialog.current?.close()}
          >
            <span aria-hidden="true">×</span>
          </button>
          <div className="wrapped-slide" aria-live="polite" aria-atomic="true" onClick={advance}>
            <div className="wrapped-reel-content">
              {card.emoji && (
                <span className="wrapped-reel-emoji" aria-hidden="true">
                  {card.emoji}
                </span>
              )}
              <h3>{card.title}</h3>
              {card.content}
              {index === 0 && <MissingRates count={board.review?.missingRateCount ?? 0} />}
              {last ? (
                <p className="wrapped-reel-end">Return to Wrapped →</p>
              ) : (
                index === 0 && <p className="wrapped-reel-hint">Tap to continue</p>
              )}
            </div>
          </div>
          <button
            className="wrapped-reel-zone wrapped-reel-back"
            type="button"
            aria-label="Previous card"
            disabled={index === 0}
            onClick={back}
          >
            <span aria-hidden="true">‹</span>
          </button>
          <button
            ref={next}
            className="wrapped-reel-zone wrapped-reel-next"
            type="button"
            aria-label={last ? "Return to Wrapped" : "Next card"}
            onClick={advance}
          >
            <span aria-hidden="true">›</span>
          </button>
        </div>
      </dialog>
    </>
  )
}
