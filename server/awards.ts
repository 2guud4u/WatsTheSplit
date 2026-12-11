import type { AwardCandidate, AwardRule, Reading } from "./awardSelection.ts"
import { rankAward } from "./awardSelection.ts"
import type { Amount, PersonStats, TripStats } from "./stats.ts"
import { mutualCounts, partners, tally } from "./stats.ts"

const catChampion = [
  ["Food", "🍽️", "MVP · Most Voracious Person", "The Buffet Battalion"],
  ["Drinks", "🍻", "Chief Hydration Officer", "The Liquid Assets"],
  ["Coffee", "☕", "The Caffeine Addict", "The Bean Counters"],
  ["Groceries", "🛒", "The Snack Barron", "The Cart Pushers"],
  ["Transport", "🚕", "The Backseat Driver", "The Wheel Deal"],
  ["Lodging", "🏨", "The Sleep King", "The Pillow Talk Posse"],
  ["Activities", "🎟️", "The Adrenaline Junkie", "The Thrill Seekers"],
  ["Tickets", "🎫", "The Queue Jumper", "The Turnstile Gang"],
  ["Shopping", "🛍️", "The Retail Therapist", "The Retail Therapists"],
  ["Souvenirs", "🧸", "The Trinket Hoarder", "The Trinket Tribe"],
  ["Fees", "💳", "The Fine Print Fan", "The Fine Print Club"],
  ["Nightlife", "🌙", "The Night Owl", "The Last Call Crew"],
  ["Wellness", "💆", "The Zen Master", "The Spa Society"],
  ["Other", "📦", "The Miscellaneous Maniac", "The Miscellaneous Society"],
] as const

const categoryAwards = [
  ["roommates", 2, ["Lodging"], "🏨", "Roommates"],
  ["drinking-buddies", 2, ["Drinks"], "🍻", "Drinking Buddies"],
  ["table-for-two", 2, ["Food"], "🍽️", "Table for Two"],
  ["jet-lag", 2, ["Transport"], "🚕", "Jet Lag Gang"],
  ["duo-of-darkness", 2, ["Drinks", "Nightlife"], "🌃", "Duo of Darkness"],
  ["adventure-buddies", 2, ["Activities", "Tickets"], "🎢", "Adventure Buddies"],
  ["trio-de-noche", 3, ["Drinks", "Nightlife"], "🌙", "Trio de Noche"],
  ["suite", 3, ["Lodging"], "🏨", "The Threesome Suite"],
  ["three-is-a-crowd", 3, ["Food"], "🍽️", "Three's a Crowd"],
  ["the-van", 4, ["Transport"], "🚕", "The Van"],
  ["dinner-for-four", 4, ["Food"], "🍽️", "Dinner for Four"],
  ["the-foursome", 4, ["Activities", "Tickets"], "🎢", "The Foursome"],
] as const

const memberKeys = (key: string) => key.split(">")
const expenses = (count: number) => `${count} expense${count === 1 ? "" : "s"}`

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

function* peopleBy(st: TripStats, value: (person: PersonStats, key: string) => number): Generator<Reading> {
  for (const [key, p] of st.people) {
    const v = value(p, key)
    if (v > 0) {
      yield [key, v]
    }
  }
}

function* byAmount(series: ReadonlyMap<string, Amount>): Generator<Reading> {
  for (const [key, { units, count }] of series) {
    yield [key, units, count]
  }
}

function* personAmounts(st: TripStats, amount: (person: PersonStats) => Amount | undefined): Generator<Reading> {
  for (const [key, p] of st.people) {
    const a = amount(p)
    if (a?.units) {
      yield [key, a.units, a.count]
    }
  }
}

function* categoryGroups(st: TripStats, size: number, cats: readonly string[]): Generator<Reading> {
  const amounts = new Map<string, Amount>()
  for (const cat of cats) {
    for (const [key, a] of st.categoryGroups.get(cat) ?? []) {
      if (st.groups.get(key)?.length === size) {
        tally(amounts, key, a.units, a.count)
      }
    }
  }
  yield* byAmount(amounts)
}

/** Generate all candidates whose recorded evidence supports the award's claim. */
export function buildAwards(
  st: TripStats,
  format: (units: number) => string,
  scale: number,
  outgoing: ReadonlyMap<string, Amount>,
  hasOpenBalances: boolean,
  journey: boolean
): AwardCandidate[] {
  const awards: AwardCandidate[] = []
  const award = (series: Iterable<Reading>, rule: AwardRule) => rankAward(awards, rule, series)
  const moneyFloor = 0.5 / scale
  const pairRule = { recipients: memberKeys }

  award(byAmount(outgoing), {
    id: "iou",
    title: "Chief IOU Officer",
    emoji: "🧾",
    floor: moneyFloor,
    saturation: 4,
    winnerOnly: true,
    detail: (v) => `${format(v)} owed across current balances`,
  })
  award(
    personAmounts(st, (p) => p.paid),
    {
      id: "sugar-daddy",
      title: "Sugar Daddy",
      emoji: "💸",
      floor: moneyFloor,
      saturation: 5,
      detail: (v) => `${format(v)} paid toward expenses`,
    }
  )
  function* shareGap(fronted: boolean): Generator<Reading> {
    for (const [key, p] of st.people) {
      const gap = p.paid.units - p.spent.units
      const v = fronted ? gap : -gap
      if (v > 0) {
        yield [key, v, Math.max(p.paid.count, p.spent.count)]
      }
    }
  }
  award(shareGap(false), {
    id: "freeloader",
    title: "Freeloader-in-Chief",
    emoji: "🫥",
    floor: moneyFloor,
    saturation: 5,
    winnerOnly: true,
    detail: (v) => `${format(v)} more in shares than they paid toward expenses`,
  })
  award(shareGap(true), {
    id: "lucky-one",
    title: "The Lucky One",
    emoji: "🍀",
    floor: moneyFloor,
    saturation: 5,
    detail: (v) => `paid ${format(v)} more toward expenses than their own shares`,
  })
  for (const [cat, emoji, title] of catChampion) {
    award(
      personAmounts(st, (p) => p.categories.get(cat)),
      {
        id: `category-${cat}`,
        title,
        emoji,
        floor: moneyFloor,
        saturation: 4,
        winnerOnly: true,
        detail: (v) => `biggest share of ${cat.toLowerCase()} spending: ${format(v)}`,
      }
    )
  }
  for (const [id, title, emoji, metric, floor, saturation, detail] of [
    ["human-atm", "Human ATM", "🏧", "paidCount", 2, 8, (v: number) => `paid for ${expenses(v)}`],
    ["split-royalty", "Split King/Queen", "🤝", "splitCount", 2, 8, (v: number) => `split ${expenses(v)}`],
    [
      "receipt-auditor",
      "The Receipt Auditor",
      "🕵️",
      "views",
      1,
      8,
      (v: number) => `opened balance details ${v} ${v === 1 ? "time" : "times"}`,
    ],
    ["tax-man", "The Tax Man", "🧮", "created", 2, 8, (v: number) => `logged ${expenses(v)}`],
    ["accountant", "The Accountant", "🤓", "typed", 2, 8, (v: number) => `${v} exact shares recorded for them`],
    ["itemizer", "The Itemizer", "📝", "itemLines", 2, 10, (v: number) => `${v} itemized lines to their name`],
  ] as const) {
    award(
      peopleBy(st, (p) => p[metric]),
      { id, title, emoji, floor, saturation, detail }
    )
  }
  function* biggestShares(): Generator<Reading> {
    for (const [key, p] of st.people) {
      if (p.biggestShare > 0) {
        yield [key, p.biggestShare, p.spent.count]
      }
    }
  }
  award(biggestShares(), {
    id: "champagne",
    title: "Champagne Tastes",
    emoji: "🍾",
    floor: moneyFloor,
    saturation: 5,
    winnerOnly: true,
    detail: (v) => `biggest single share: ${format(v)}`,
  })
  award(
    personAmounts(st, (p) => p.spent),
    {
      id: "penny-pincher",
      title: "Penny Pincher",
      emoji: "🤏",
      floor: moneyFloor,
      saturation: 5,
      winnerOnly: true,
      smallerWins: true,
      detail: (v) => `smallest total in shares: ${format(v)}`,
    }
  )
  award(
    peopleBy(st, (p) => p.covered.size),
    {
      id: "sponsor",
      title: "The Sponsor",
      emoji: "🌟",
      floor: 2,
      saturation: 6,
      detail: (v) => `fronted expenses for ${v} different people`,
    }
  )
  function* spendPatterns(singleDay: boolean): Generator<Reading> {
    for (const [key, p] of st.people) {
      if (!p.spent.units) {
        continue
      }
      if (!singleDay) {
        yield [key, p.spent.units / st.totalShares, p.spent.count]
      } else if (p.daily.size > 1) {
        let max = 0
        for (const value of p.daily.values()) {
          max = Math.max(max, value)
        }
        yield [key, max / p.spent.units, p.spent.count]
      }
    }
  }
  award(spendPatterns(false), {
    id: "solo-mission",
    title: "Solo Mission",
    emoji: "💪",
    floor: 0.3,
    saturation: 5,
    detail: (v) => `${Math.round(v * 100)}% of all assigned shares`,
  })
  award(spendPatterns(true), {
    id: "splurger",
    title: "The Splurger",
    emoji: "⚡",
    floor: 0.5,
    saturation: 6,
    detail: (v) => `${Math.round(v * 100)}% of their shares in one day (UTC)`,
  })

  function* settlements(reciprocal: boolean): Generator<Reading> {
    for (const [key, row] of st.settlements) {
      yield reciprocal ? [key, row.matched] : [key, row.minor, row.count]
    }
  }
  award(settlements(true), {
    ...pairRule,
    id: "transactional-couple",
    title: "Transactional Couple",
    emoji: "💞",
    floor: 1,
    saturation: 4,
    detail: (_v, key) => {
      const n = st.settlements.get(key)?.reciprocalTrips ?? 0
      return `Settlements recorded both ways ${journey ? `on ${n} ${n === 1 ? "Trip" : "Trips"}` : "on this Trip"}`
    },
  })
  award(settlements(false), {
    ...pairRule,
    id: "money-couple",
    title: "Money Couple",
    emoji: "💑",
    floor: 1,
    saturation: 4,
    winnerOnly: true,
    detail: (v) => `${format(v / scale)} recorded toward balances between them`,
  })
  award(st.cover, {
    ...pairRule,
    id: "piggybacker",
    title: "Cover Piggybacker",
    emoji: "🫰",
    floor: 2,
    saturation: 6,
    detail: (v, key) => `${st.people.get(memberKeys(key)[0] ?? "")?.name} covered the other on ${expenses(v)}`,
  })
  award(mutualCounts(st.cover), {
    ...pairRule,
    id: "tag-team",
    title: "Tag Team",
    emoji: "🤝",
    floor: 1,
    saturation: 4,
    detail: (v) => `covered each other on at least ${expenses(v)} each way`,
  })
  for (const [id, title, emoji, series, detail] of [
    [
      "codependent-diners",
      "Codependent Diners",
      "🍔",
      st.diners,
      (v: number) => `${expenses(v)} for meals just the two of them`,
    ],
    ["three-musketeers", "Three Musketeers", "⚔️", st.sharedItems, (v: number) => `split ${v} items as a trio`],
    [
      "two-person-crew",
      "Two-Person Crew",
      "👯",
      st.audienceSize >= 3 ? st.two : null,
      (v: number) => `${expenses(v)} just the two of them`,
    ],
    [
      "core-trio",
      "Core Trio",
      "👨‍👦‍👦",
      st.audienceSize >= 4 ? st.three : null,
      (v: number) => `${expenses(v)} just the three of them`,
    ],
    ["early-birds", "Early Birds", "🌅", st.early, (v: number) => `${expenses(v)} they split before 9am (UTC)`],
    ["last-call-duo", "Last Call Duo", "🌙", st.late, (v: number) => `${expenses(v)} they split at 9pm or later (UTC)`],
  ] as const) {
    if (series) {
      award(series, { ...pairRule, id, title, emoji, floor: 2, saturation: 6, detail })
    }
  }
  for (const [id, size, cats, emoji, title] of categoryAwards) {
    award(categoryGroups(st, size, cats), {
      ...pairRule,
      id,
      title,
      emoji,
      floor: moneyFloor,
      saturation: 4,
      detail: (v) => `${format(v)} in ${cats.join(" or ").toLowerCase()} shares for just this group`,
    })
  }
  const categorized = [...st.categoryGroups.keys()]
  for (const [id, size, title, emoji] of [
    ["big-three", 3, "The Big Three", "💰"],
    ["big-four", 4, "The Big Four", "🧮"],
  ] as const) {
    if (st.audienceSize <= size) {
      continue
    }
    award(categoryGroups(st, size, categorized), {
      ...pairRule,
      id,
      title,
      emoji,
      floor: moneyFloor,
      saturation: 4,
      winnerOnly: true,
      detail: (v) => `${format(v)} in the biggest total of categorized shares for a group of ${size}`,
    })
  }

  const everything = [...st.people.keys()].sort(byKey)
  const group = (
    id: string,
    title: string,
    emoji: string,
    members: readonly string[],
    value: number,
    saturation: number,
    detail: string
  ) => {
    if (members.length > 0) {
      award([[id, value]], { id, title, emoji, recipients: () => members, saturation, detail: () => detail })
    }
  }
  group("whole-squad", "The Whole Squad", "🧑‍🤝‍🧑", everything, st.allIn, 4, `${expenses(st.allIn)} everyone shared`)
  if (!hasOpenBalances && st.cleared.size > 0) {
    group(
      "clean-sweep",
      "Clean Sweep",
      "🧹",
      [...st.cleared].sort(byKey),
      st.cleared.size,
      6,
      "No recorded balances left to settle"
    )
  }
  if (st.expenses.size > 0) {
    const ghosts = everything.filter((key) => {
      const p = st.people.get(key)
      return p && p.paidCount === 0 && p.splitCount === 0
    })
    group("ghost", "The Ghost", "👻", ghosts, st.expenses.size, 10, "Never paid for or split an expense")
  }

  const coSharers = st.allIn === 0 ? partners(st, journey ? Infinity : 3) : undefined
  if (
    st.audienceSize >= 4 &&
    (!coSharers || (coSharers.size === st.audienceSize && [...coSharers.values()].every((others) => others.size >= 3)))
  ) {
    group(
      "pack",
      "The Pack",
      "🎉",
      everything,
      st.groups.size,
      4,
      "Everyone split expenses with at least three other people"
    )
  }
  function* expenseMoments(kind: "family" | "circus" | "iceberg"): Generator<Reading> {
    const moments: [string, number][] = []
    for (const [key, e] of st.expenses) {
      if (kind === "family" && (e.category !== "Food" || e.sharers.length < 4)) {
        continue
      }
      if (kind === "circus" && e.sharers.length < 4) {
        continue
      }
      const v = kind === "circus" ? e.sharers.length : e.units
      if (v !== null && v > 0) {
        moments.push([key, v])
      }
    }
    for (const [key, value] of moments) {
      yield [key, value, moments.length]
    }
  }
  for (const [id, title, emoji, winnerOnly] of [
    ["family", "Family Dinner", "🍽️", false],
    ["circus", "The Circus", "🤹", true],
    ["iceberg", "The Iceberg", "🧊", true],
  ] as const) {
    if (id === "iceberg" && !journey) {
      continue
    }
    award(expenseMoments(id), {
      id,
      title,
      emoji,
      winnerOnly,
      saturation: 4,
      floor: id === "circus" ? 4 : moneyFloor,
      recipients: (key) => st.expenses.get(key)?.sharers.filter((person) => st.people.has(person)) ?? [],
      detail: (v, key) => {
        const e = st.expenses.get(key)
        return id === "circus" ? `${v} people split “${e?.name}”` : `“${e?.name}” · ${format(v)}`
      },
    })
  }

  function* categorizedSpend(): Generator<Reading> {
    for (const [cat, a] of st.categories) {
      if (cat !== "Uncategorized") {
        yield [cat, a.units, a.count]
      }
    }
  }
  award(categorizedSpend(), {
    id: "category-squad",
    title: (key) => catChampion.find(([cat]) => cat === key)?.[3] ?? "Category Champion",
    emoji: "🏆",
    floor: moneyFloor,
    saturation: 4,
    winnerOnly: true,
    recipients: () => [],
    detail: (_v, key) => `most categorized spend went to ${key}`,
  })

  if (journey) {
    award(
      personAmounts(st, (p) => p.spent),
      {
        id: "whale",
        title: "Whale of the Journey",
        emoji: "💎",
        floor: moneyFloor,
        saturation: 5,
        winnerOnly: true,
        detail: (v) => `largest total in shares: ${format(v)}`,
      }
    )
    for (const [id, title, emoji, metric, saturation, detail] of [
      [
        "currency-collector",
        "Currency Collector",
        "🪙",
        (p: PersonStats) => p.currencies.size,
        4,
        (v: number) => `paid or split expenses in ${v} currencies`,
      ],
      [
        "always-boarding",
        "Always Boarding",
        "🚂",
        (p: PersonStats) => p.paidTrips,
        4,
        (v: number) => `paid for expenses on ${v} Trips`,
      ],
      [
        "the-bank",
        "The Bank",
        "💳",
        (p: PersonStats) => p.coveredTrips,
        4,
        (v: number) => `covered others on ${v} Trips`,
      ],
      [
        "the-glue",
        "The Glue",
        "🤝",
        (_p: PersonStats, key: string) => (coSharers ? (coSharers.get(key)?.size ?? 0) : st.audienceSize - 1),
        6,
        (v: number) => `split expenses with ${v} different people`,
      ],
    ] as const) {
      award(peopleBy(st, metric), { id, title, emoji, floor: 2, saturation, detail })
    }
  }
  return awards
}
