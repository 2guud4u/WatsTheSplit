export type AwardRule = {
  id: string
  title: string | ((key: string) => string)
  emoji: string
  floor?: number
  saturation: number
  winnerOnly?: boolean
  smallerWins?: boolean
  recipients?: (key: string) => readonly string[]
  detail: (value: number, key: string) => string
}

/** A metric reading and its supporting volume. For counts, the reading is also the volume. */
export type Reading = readonly [key: string, value: number, volume?: number]
export type AwardCandidate = {
  rule: AwardRule
  key: string
  members: readonly string[]
  value: number
  strength: number
}

const LONE_HEADROOM = 0.5
const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** Normalize like-for-like evidence before different award types compete. */
export function rankAward(awards: AwardCandidate[], rule: AwardRule, readings: Iterable<Reading>) {
  const qualified: Reading[] = []
  const quality = (value: number) => (rule.smallerWins ? 1 / value : value)
  let best = 0
  let second = 0
  for (const reading of readings) {
    const [, value] = reading
    if (value <= 0 || !Number.isFinite(value)) {
      continue
    }
    const q = quality(value)
    if (q > best) {
      second = best
      best = q
    } else if (q > second) {
      second = q
    }
    if (value >= (rule.floor ?? 0)) {
      qualified.push(reading)
    }
  }
  if (qualified.length === 0) {
    return
  }
  let headroom = second === 0 ? LONE_HEADROOM : 1 - second / best
  if (qualified.length === 1) {
    headroom = Math.min(LONE_HEADROOM, headroom)
  }
  for (const [key, value, volume = value] of qualified) {
    const q = quality(value)
    if (rule.winnerOnly && q !== best) {
      continue
    }
    const members = rule.recipients ? rule.recipients(key) : [key]
    // Runners-up can help cover people, but their evidence is discounted relative to the leader.
    const strength = headroom * Math.min(1, volume / rule.saturation) * (q / best)
    awards.push({ rule, key, members, value, strength })
  }
}

const LIMIT = 7
const STATES_PER_SLOT = 128
const MAX_TRANSITIONS = 100_000
const awardOrder = (a: AwardCandidate, b: AwardCandidate) =>
  b.strength - a.strength || byKey(a.rule.id, b.rule.id) || byKey(a.key, b.key)

const PERSONAL_AWARD_LIMIT = 3

/** Prefer personal titles absent from the page, then fill any remaining slots by strength. */
export function selectRecapAwards(
  awards: readonly AwardCandidate[],
  page: readonly AwardCandidate[],
  viewerKey: string | null
) {
  const pageRules = new Set<string>()
  if (viewerKey !== null) {
    for (const award of page) {
      pageRules.add(award.rule.id)
    }
  }
  const personalOrder = (a: AwardCandidate, b: AwardCandidate) =>
    Number(pageRules.has(a.rule.id)) - Number(pageRules.has(b.rule.id)) || awardOrder(a, b)
  const personal: AwardCandidate[] = []
  let group: AwardCandidate | undefined
  for (const award of awards) {
    if (viewerKey === null || !award.members.includes(viewerKey)) {
      if (personal.length === 0 && (!group || awardOrder(award, group) < 0)) {
        group = award
      }
      continue
    }
    let slot = personal.findIndex((other) => other.rule.id === award.rule.id)
    if (slot < 0) {
      slot = Math.min(personal.length, PERSONAL_AWARD_LIMIT - 1)
    }
    const replaced = personal[slot]
    if (replaced && personalOrder(award, replaced) >= 0) {
      continue
    }
    // Move the new candidate up from the replaced title or the last slot.
    while (slot > 0) {
      const previous = personal[slot - 1]
      if (!previous || personalOrder(award, previous) >= 0) {
        break
      }
      personal[slot--] = previous
    }
    personal[slot] = award
  }
  return { personal, group: personal.length === 0 ? group : undefined }
}

type Option = { award: AwardCandidate; mask: bigint; size: number }
type Slate = {
  mask: bigint
  people: number
  score: number
  count: number
  last?: Option
  previous?: Slate
}
const empty: Slate = { mask: 0n, people: 0, score: 0, count: 0 }

function popcount(bits: bigint) {
  let n = 0
  for (; bits; bits &= bits - 1n) {
    n++
  }
  return n
}

const slateOrder = (a: Slate, b: Slate) => b.people - a.people || b.score - a.score || b.count - a.count
const append = (s: Slate, o: Option, mask: bigint, people: number, score: number): Slate => ({
  mask,
  people,
  score,
  count: s.count + 1,
  last: o,
  previous: s,
})

function greedy(groups: Option[][]) {
  let slate = empty
  const used = new Set<string>()
  while (slate.count < LIMIT) {
    let choice: Option | undefined
    let gain = -1
    for (const group of groups) {
      for (const option of group) {
        if (used.has(option.award.rule.id) || option.size < gain) {
          continue
        }
        const added = popcount(option.mask & ~slate.mask)
        if (added > gain || (added === gain && choice && awardOrder(option.award, choice.award) < 0)) {
          choice = option
          gain = added
        }
      }
    }
    if (!choice) {
      break
    }
    used.add(choice.award.rule.id)
    slate = append(slate, choice, slate.mask | choice.mask, slate.people + gain, slate.score + choice.award.strength)
  }
  return slate
}

/** Multiple-choice maximum coverage: one candidate per award, seven cards at most. */
export function selectAwards(awards: readonly AwardCandidate[]): AwardCandidate[] {
  const bits = new Map<string, bigint>()
  const byRule = new Map<string, Map<bigint, Option>>()
  for (const award of awards) {
    let mask = 0n
    for (const key of award.members) {
      let bit = bits.get(key)
      if (bit === undefined) {
        bit = 1n << BigInt(bits.size)
        bits.set(key, bit)
      }
      mask |= bit
    }
    let group = byRule.get(award.rule.id)
    if (!group) {
      group = new Map()
      byRule.set(award.rule.id, group)
    }
    const existing = group.get(mask)
    if (!existing || awardOrder(award, existing.award) < 0) {
      group.set(mask, { award, mask, size: popcount(mask) })
    }
  }
  const groups = [...byRule.values()].map((group) => [...group.values()].sort((a, b) => awardOrder(a.award, b.award)))
  groups.sort((a, b) => {
    const first = a[0]
    const other = b[0]
    return first && other ? awardOrder(first.award, other.award) : 0
  })
  // Keep a full greedy slate as an incumbent. The search is exact until the state or work cap kicks in.
  let best = greedy(groups)
  const slots = Array.from({ length: LIMIT + 1 }, () => new Map<bigint, Slate>())
  slots[0]?.set(0n, empty)
  let transitions = 0
  search: for (const group of groups) {
    // Descending slots prevent two candidates of this title from reaching the same slate.
    for (let i = LIMIT - 1; i >= 0; i--) {
      const from = slots[i]
      const target = slots[i + 1]
      if (!from || !target) {
        continue
      }
      for (const state of from.values()) {
        for (const option of group) {
          if (++transitions > MAX_TRANSITIONS) {
            break search
          }
          const mask = state.mask | option.mask
          const score = state.score + option.award.strength
          const previous = target.get(mask)
          if (previous && previous.score >= score) {
            continue
          }
          const people = state.people + popcount(option.mask & ~state.mask)
          const next = append(state, option, mask, people, score)
          target.set(mask, next)
          if (slateOrder(next, best) < 0) {
            best = next
          }
        }
      }
      if (target.size > STATES_PER_SLOT) {
        slots[i + 1] = new Map(
          [...target.values()]
            .sort(slateOrder)
            .slice(0, STATES_PER_SLOT)
            .map((state) => [state.mask, state])
        )
      }
    }
  }
  const picked: AwardCandidate[] = []
  for (let slate: Slate | undefined = best; slate?.last; slate = slate.previous) {
    picked.push(slate.last.award)
  }
  return picked.sort(awardOrder)
}
