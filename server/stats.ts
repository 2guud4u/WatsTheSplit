import { decimals } from "./currencies.ts"
import type { TripRows } from "./ledger.ts"
import { effectiveRate, effectiveShares } from "./ledger.ts"

export type Amount = { units: number; count: number }

export function add<K>(map: Map<K, number>, key: K, value: number) {
  map.set(key, (map.get(key) ?? 0) + value)
}

export function tally<K>(map: Map<K, Amount>, key: K, units: number, count = 1) {
  const current = map.get(key)
  if (current) {
    current.units += units
    current.count += count
  } else {
    map.set(key, { units, count })
  }
}

export type PersonStats = {
  name: string
  views: number
  paid: Amount
  spent: Amount
  paidCount: number
  splitCount: number
  created: number
  typed: number
  biggestShare: number
  itemLines: number
  paidTrips: number
  coveredTrips: number
  currencies: Set<string>
  covered: Set<string>
  categories: Map<string, Amount>
  daily: Map<string, number>
}

/** Start attribution for an eligible Member or Person. */
export function personStats(name: string, views: number): PersonStats {
  return {
    name,
    views,
    paid: { units: 0, count: 0 },
    spent: { units: 0, count: 0 },
    paidCount: 0,
    splitCount: 0,
    created: 0,
    typed: 0,
    biggestShare: 0,
    itemLines: 0,
    paidTrips: 0,
    coveredTrips: 0,
    currencies: new Set<string>(),
    covered: new Set<string>(),
    categories: new Map<string, Amount>(),
    daily: new Map<string, number>(),
  }
}
type ExpenseFact = {
  name: string
  category: string | null
  units: number | null
  sharers: string[]
}

type SettlementPair = { minor: number; count: number; matched: number; reciprocalTrips: number }

export type TripStats = {
  people: Map<string, PersonStats>
  audienceSize: number
  expenses: Map<string, ExpenseFact>
  totalSpend: number
  totalShares: number
  missingRateCount: number
  currencies: Set<string>
  daily: Map<string, number>
  categories: Map<string, Amount>
  groups: Map<string, string[]>
  categoryGroups: Map<string, Map<string, Amount>>
  two: Map<string, number>
  three: Map<string, number>
  diners: Map<string, number>
  sharedItems: Map<string, number>
  early: Map<string, number>
  late: Map<string, number>
  cover: Map<string, number>
  settlements: Map<string, SettlementPair>
  cleared: Set<string>
  allIn: number
}

/** Start a recap for the full roster, with attribution limited to eligible People. */
export function emptyStats(people: Map<string, PersonStats>, audienceSize: number): TripStats {
  return {
    people,
    audienceSize,
    expenses: new Map<string, ExpenseFact>(),
    totalSpend: 0,
    totalShares: 0,
    missingRateCount: 0,
    currencies: new Set<string>(),
    daily: new Map<string, number>(),
    categories: new Map<string, Amount>(),
    groups: new Map<string, string[]>(),
    categoryGroups: new Map<string, Map<string, Amount>>(),
    two: new Map<string, number>(),
    three: new Map<string, number>(),
    diners: new Map<string, number>(),
    sharedItems: new Map<string, number>(),
    early: new Map<string, number>(),
    late: new Map<string, number>(),
    cover: new Map<string, number>(),
    settlements: new Map<string, SettlementPair>(),
    cleared: new Set<string>(),
    allIn: 0,
  }
}

/** Collect one Trip into a recap. Member keys already resolve to People in a Journey. */
export function collectStats(st: TripStats, rows: TripRows, keys: ReadonlyMap<string, string>) {
  const { people } = st
  const paidOnTrip = new Set<PersonStats>()
  const coveredOnTrip = new Set<PersonStats>()
  const debt = new Map<string, number>()
  const paidShares = new Map<string, number>()
  for (const e of rows.expenses) {
    const category = e.category || null
    const day = e.recorded_at.slice(0, 10) // The recorded timestamp is UTC, not viewer-local.
    const rate = effectiveRate(e, rows.trip.settle_currency)
    const factor = rate === null ? null : rate / 10 ** decimals(e.currency)
    const units = factor === null ? null : e.total_minor * factor
    st.currencies.add(e.currency)
    if (units === null) {
      st.missingRateCount++
    } else {
      st.totalSpend += units
      if (units > 0) {
        add(st.daily, day, units)
        tally(st.categories, category ?? "Uncategorized", units)
      }
    }

    const creator = e.created_by_member_id ? people.get(keys.get(e.created_by_member_id) ?? "") : undefined
    if (creator) {
      creator.created++
    }
    const payerKey = e.payer_member_id ? keys.get(e.payer_member_id) : undefined
    const payer = payerKey ? people.get(payerKey) : undefined
    if (payer && e.total_minor > 0) {
      payer.paidCount++
      paidOnTrip.add(payer)
      payer.currencies.add(e.currency)
      if (units !== null) {
        payer.paid.units += units
        payer.paid.count++
      }
    }

    const paid = new Set<string>()
    for (const part of rows.participants[e.id] ?? []) {
      if (part.paid) {
        paid.add(part.member_id)
      }
      if (part.share_minor === null) {
        continue
      }
      const person = people.get(keys.get(part.member_id) ?? "")
      if (person) {
        person.typed++
      }
    }
    const shares = new Map<string, number>()
    for (const s of effectiveShares(rows, e)) {
      const key = keys.get(s.member_id)
      const minor = s.minor ?? 0
      if (!key || minor <= 0) {
        continue
      }
      add(shares, key, minor)
      if (payerKey && payerKey !== key && factor !== null) {
        const pair = `${key}>${payerKey}`
        const amount = minor * factor
        add(debt, pair, amount)
        if (paid.has(s.member_id)) {
          add(paidShares, pair, amount)
        }
      }
    }
    let sharedUnits = 0
    for (const [key, minor] of shares) {
      const share = factor === null ? null : minor * factor
      sharedUnits += share ?? 0
      const person = people.get(key)
      if (person) {
        person.splitCount++
        person.currencies.add(e.currency)
        if (share !== null && share > 0) {
          person.spent.units += share
          person.spent.count++
          person.biggestShare = Math.max(person.biggestShare, share)
          add(person.daily, day, share)
          tally(person.categories, category ?? "Uncategorized", share)
        }
      }
      if (payer && payerKey !== key && e.total_minor > 0) {
        coveredOnTrip.add(payer)
        payer.covered.add(key)
        if (person) {
          add(st.cover, `${payerKey}>${key}`, 1)
        }
      }
    }
    st.totalShares += sharedUnits
    const sharers = [...shares.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    st.expenses.set(e.id, { name: e.name, category, units, sharers })
    if (sharers.length >= 2) {
      const group = sharers.join(">")
      if (!st.groups.has(group)) {
        st.groups.set(group, sharers)
      }
      if (sharers.length === st.audienceSize && sharers.length >= 3) {
        st.allIn++
      }
      // Keep the actual group size. Opting out can't turn a group bill into a duo bill.
      if (sharers.length <= 4 && sharers.every((key) => people.has(key))) {
        if (sharers.length === 2) {
          add(st.two, group, 1)
          if (category === "Food") {
            add(st.diners, group, 1)
          }
          const hour = Number(e.recorded_at.slice(11, 13))
          if (hour < 9) {
            add(st.early, group, 1)
          } else if (hour >= 21) {
            add(st.late, group, 1)
          }
        } else if (sharers.length === 3) {
          add(st.three, group, 1)
        }
        if (category && sharedUnits > 0) {
          let categoryGroups = st.categoryGroups.get(category)
          if (!categoryGroups) {
            categoryGroups = new Map()
            st.categoryGroups.set(category, categoryGroups)
          }
          tally(categoryGroups, group, sharedUnits)
        }
      }
    }
    for (const item of rows.items[e.id] ?? []) {
      const sharers = new Set<string>()
      for (const id of item.sharers) {
        const key = keys.get(id)
        if (key) {
          sharers.add(key)
        }
      }
      let allVisible = true
      for (const key of sharers) {
        const person = people.get(key)
        if (person) {
          person.itemLines++
        } else {
          allVisible = false
        }
      }
      if (allVisible && sharers.size === 3) {
        add(st.sharedItems, [...sharers].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(">"), 1)
      }
    }
  }
  for (const person of paidOnTrip) {
    person.paidTrips++
  }
  for (const person of coveredOnTrip) {
    person.coveredTrips++
  }

  const halfMinor = 0.5 / 10 ** decimals(rows.trip.settle_currency)
  const recordCleared = (pair: string) => {
    for (const key of pair.split(">")) {
      if (people.has(key)) {
        st.cleared.add(key)
      }
    }
  }
  for (const [pair, amount] of paidShares) {
    if (amount >= halfMinor) {
      recordCleared(pair)
    }
  }
  const directions = new Map<string, number>()
  for (const s of rows.settlements) {
    const from = keys.get(s.from_member)
    const to = keys.get(s.to_member)
    if (!from || !to || from === to || s.amount_minor <= 0) {
      continue
    }
    const directed = `${from}>${to}`
    if ((debt.get(directed) ?? 0) >= halfMinor) {
      recordCleared(directed)
    }
    if (!people.has(from) || !people.has(to)) {
      continue
    }
    const pair = from < to ? directed : `${to}>${from}`
    let entry = st.settlements.get(pair)
    if (!entry) {
      entry = { minor: 0, count: 0, matched: 0, reciprocalTrips: 0 }
      st.settlements.set(pair, entry)
    }
    entry.minor += s.amount_minor
    entry.count++
    add(directions, directed, 1)
  }
  // A Journey settle-up can write opposite directions on different Trips for one net payment.
  for (const [pair, count] of mutualCounts(directions)) {
    const entry = st.settlements.get(pair)
    if (entry) {
      entry.matched += count
      entry.reciprocalTrips++
    }
  }
}

/** Count matching records in both directions for each distinct pair. */
export function* mutualCounts(directions: ReadonlyMap<string, number>) {
  for (const [pair, count] of directions) {
    const [from = "", to = ""] = pair.split(">")
    if (from >= to) {
      continue
    }
    const other = directions.get(`${to}>${from}`)
    if (other) {
      yield [pair, Math.min(count, other)] as const
    }
  }
}

/** Count actual co-sharers, including people who opted out of being named. */
export function partners(st: TripStats, cap = Infinity) {
  const byPerson = new Map<string, Set<string>>()
  for (const group of st.groups.values()) {
    for (const key of group) {
      let set = byPerson.get(key)
      if (!set) {
        set = new Set()
        byPerson.set(key, set)
      }
      if (set.size >= cap) {
        continue
      }
      for (const other of group) {
        if (other !== key) {
          set.add(other)
        }
        if (set.size >= cap) {
          break
        }
      }
    }
  }
  return byPerson
}
