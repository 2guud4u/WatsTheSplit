import type { Award, BalancePair, FunBoard } from "../shared/wire.ts"
import type { AwardCandidate } from "./awardSelection.ts"
import { selectAwards, selectRecapAwards } from "./awardSelection.ts"
import { buildAwards } from "./awards.ts"
import { decimals } from "./currencies.ts"
import type { JourneyRows, TripRows } from "./ledger.ts"
import { journeyBalance, tripBalances } from "./ledger.ts"
import type { Amount, PersonStats, TripStats } from "./stats.ts"
import { collectStats, emptyStats, personStats, tally } from "./stats.ts"
import type { Member } from "./types.ts"
import { personalReview, review } from "./wrappedReview.ts"

function board(
  st: TripStats,
  currency: string,
  outgoing: ReadonlyMap<string, Amount>,
  hasOpenBalances: boolean,
  journey: boolean,
  viewerKey: string | null
): FunBoard {
  const precision = decimals(currency)
  const money = new Intl.NumberFormat("en-US", { minimumFractionDigits: precision, maximumFractionDigits: precision })
  const format = (units: number) => `${money.format(units)} ${currency}`
  const candidates = buildAwards(st, format, 10 ** precision, outgoing, hasOpenBalances, journey)
  const page = selectAwards(candidates)
  const toAward = ({ rule, key, value, members }: AwardCandidate): Award => {
    const labels: string[] = []
    for (const key of members) {
      const person = st.people.get(key)
      if (person) {
        labels.push(person.name)
      }
    }
    return {
      emoji: rule.emoji,
      title: typeof rule.title === "string" ? rule.title : rule.title(key),
      members: labels,
      detail: rule.detail(value, key),
    }
  }
  const viewer = viewerKey === null ? undefined : st.people.get(viewerKey)
  const recap = selectRecapAwards(candidates, page, viewerKey)
  const personal = viewer && personalReview(viewer, format, recap.personal.map(toAward))
  const board: FunBoard = { awards: page.map(toAward), review: review(st, format) }
  if (personal) {
    board.personal = personal
  }
  if (recap.group) {
    board.recap_award = toAward(recap.group)
  }
  return board
}

/** Build the Trip recap using the same Balances as the Trip view. */
export function funBoard(
  rows: TripRows,
  viewerMemberId: string | null = null,
  pairs: readonly BalancePair[] = tripBalances(rows).pairs
): FunBoard {
  const people = new Map<string, PersonStats>()
  const keys = new Map<string, string>()
  for (const m of rows.members) {
    keys.set(m.id, m.id)
    if (!m.opted_out_fun) {
      people.set(m.id, personStats(m.name, m.detail_views ?? 0))
    }
  }
  const st = emptyStats(people, rows.members.length)
  collectStats(st, rows, keys)
  const outgoing = new Map<string, Amount>()
  for (const { from, amount } of pairs) {
    if (people.has(from)) {
      tally(outgoing, from, amount)
    }
  }
  return board(st, rows.trip.settle_currency, outgoing, pairs.length > 0, false, viewerMemberId)
}

/** Build the Journey recap; an opted-out alias hides all attribution to that Person. */
export function journeyBoard(
  jr: JourneyRows,
  myMemberIds: readonly string[] = [],
  { persons, transfers } = journeyBalance(jr)
): FunBoard {
  if (jr.trips.length === 0) {
    return { awards: [] }
  }
  const members = new Map<string, Member>()
  for (const trip of jr.trips) {
    for (const member of trip.members) {
      members.set(member.id, member)
    }
  }
  const keys = new Map<string, string>()
  const personKeys = new Map<string, string>()
  const people = new Map<string, PersonStats>()
  for (const [id, person] of persons) {
    // Linked account keys may contain the separator used in pair and group keys.
    const key = encodeURIComponent(id)
    personKeys.set(id, key)
    let hidden = false
    let views = 0
    for (const memberId of person.memberIds) {
      keys.set(memberId, key)
      const member = members.get(memberId)
      if (member?.opted_out_fun) {
        hidden = true
      }
      views += member?.detail_views ?? 0
    }
    if (!hidden) {
      people.set(key, personStats(person.name, views))
    }
  }
  let viewerKey: string | null = null
  for (const id of myMemberIds) {
    const key = keys.get(id)
    if (!key) {
      continue
    }
    if (viewerKey !== null && viewerKey !== key) {
      viewerKey = null
      break
    }
    viewerKey = key
  }
  const st = emptyStats(people, persons.size)
  for (const trip of jr.trips) {
    collectStats(st, trip, keys)
  }
  const outgoing = new Map<string, Amount>()
  for (const { from_key, amount } of transfers) {
    const key = personKeys.get(from_key)
    if (key && people.has(key)) {
      tally(outgoing, key, amount)
    }
  }
  return board(st, jr.journey.settle_currency, outgoing, transfers.length > 0, true, viewerKey)
}
