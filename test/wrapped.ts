import type { JourneyRows, TripRows } from "../server/ledger.ts"
import { funBoard, journeyBoard } from "../server/wrapped.ts"

let failed = 0
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) {
    console.log("  ok ", name)
    return
  }
  console.log("  ✗  ", name, extra ?? "")
  failed = 1
}

const wrappedTrip = (token: string, members: [string, string][]): TripRows => ({
  trip: {
    token,
    name: token,
    start_date: null,
    end_date: "2026-01-02",
    trip_currency: "USD",
    settle_currency: "USD",
    password_hash: null,
    password_text: null,
    created_at: "2026-01-01T00:00:00Z",
    password_ver: 0,
    fun_leaderboard: 1,
    nudge: 0,
    nudge_min_at: null,
    created_by_token: null,
    created_by_member_id: null,
  },
  members: members.map(([id, name]) => ({ id, name, trip_token: token, user_sub: null })),
  expenses: [],
  participants: {},
  items: {},
  settlements: [],
  photos: {},
})

const expense = (
  rows: TripRows,
  id: string,
  payer: string,
  shares: [string, number][],
  category: string | null,
  date: string,
  currency = "USD",
  rate: number | null = null
) => {
  rows.expenses.push({
    id,
    trip_token: rows.trip.token,
    name: id,
    currency,
    total_minor: shares.reduce((total, [, share]) => total + share, 0),
    payer_member_id: payer,
    category,
    rate,
    rate_provider: null,
    rate_timestamp: null,
    recorded_at: `${date}T12:00:00Z`,
    last_edited_at: `${date}T12:00:00Z`,
    last_edited_by: null,
    paid_out: 0,
  })
  rows.participants[id] = shares.map(([member_id, share_minor]) => ({ member_id, share_minor, paid: 0 }))
}

{
  const first = wrappedTrip("first", [
    ["alex1", "Alex"],
    ["other", "Alex"],
  ])
  const second = wrappedTrip("second", [
    ["alex2", "Alex"],
    ["casey", "Casey"],
  ])
  expense(
    first,
    "meal",
    "alex1",
    [
      ["alex1", 2000],
      ["other", 3000],
    ],
    "Food",
    "2026-01-01",
    "CAD",
    2
  )
  expense(
    first,
    "room",
    "other",
    [
      ["alex1", 1000],
      ["other", 17_000],
    ],
    "Lodging",
    "2026-01-02"
  )
  expense(first, "unpriced1", "alex1", [["alex1", 8000]], "Lodging", "2026-01-02", "EUR")
  expense(
    second,
    "lunch",
    "alex2",
    [
      ["alex2", 2500],
      ["casey", 2500],
    ],
    "Food",
    "2026-01-01"
  )
  expense(second, "unpriced2", "alex2", [["alex2", 9000]], "Other", "2026-01-02", "EUR")

  const trip = funBoard(first, "alex1")
  check("Trip uses the Member ID, not the duplicate label", trip.personal?.share === "50.00 USD")
  check(
    "Trip shows what the Member paid and how many Shares they had",
    trip.personal?.paid === "100.00 USD" && trip.personal.count === 3
  )
  check(
    "Trip personal category comes from the Member's Shares",
    trip.personal?.category?.name === "Food" && trip.personal.category.amount === "40.00 USD"
  )
  check(
    "Trip personal day can differ from the group day",
    trip.personal?.day?.date === "2026-01-01" && trip.review?.biggestDay?.date === "2026-01-02"
  )
  check(
    "Trip category and daily details include only the viewer's converted Shares",
    trip.personal?.categories.map(({ cat, units }) => `${cat}:${units}`).join(",") === "Food:40,Lodging:10" &&
      trip.personal.daily.map(({ day, units }) => `${day}:${units}`).join(",") === "2026-01-01:40,2026-01-02:10"
  )
  check(
    "Trip counts all logged Expenses but omits unpriced Expenses from money totals",
    trip.review?.missingRateCount === 1 && trip.review.expenseCount === 3 && trip.review.total === "280.00 USD"
  )
  check("Unclaimed viewers receive no personal highlights", funBoard(first).personal === undefined)
  const emptyTrip = wrappedTrip("empty", [["empty-member", "Alex"]])
  check(
    "A Member with no Shares receives no personal highlights",
    funBoard(emptyTrip, "empty-member").personal === undefined
  )
  const jr: JourneyRows = {
    journey: { token: "journey", name: "Journey", created_at: first.trip.created_at, settle_currency: "USD" },
    trips: [first, second],
    merges: [
      { member_id: "alex1", group_id: "same-person" },
      { member_id: "alex2", group_id: "same-person" },
    ],
  }
  const merged = journeyBoard(jr, ["alex1", "alex2"])
  check(
    "Journey merges claimed Members into one Person",
    merged.personal?.share === "75.00 USD" && merged.personal.paid === "150.00 USD" && merged.personal.count === 5
  )
  check(
    "Journey adds personal category and day Shares across Trips",
    merged.personal?.category?.amount === "65.00 USD" && merged.personal.day?.total === "65.00 USD"
  )
  check(
    "Journey details merge the viewer's Shares across Trips",
    merged.personal?.categories.map(({ cat, units }) => `${cat}:${units}`).join(",") === "Food:65,Lodging:10" &&
      merged.personal.daily.map(({ day, units }) => `${day}:${units}`).join(",") === "2026-01-01:65,2026-01-02:10"
  )
  check(
    "Journey adds missing Locked Rate counts without changing totals",
    merged.review?.missingRateCount === 2 && merged.review.expenseCount === 5 && merged.review.total === "330.00 USD"
  )
  check(
    "Journey claims for two People fall back to group review",
    journeyBoard(jr, ["alex1", "other"]).personal === undefined
  )
  second.members = second.members.map((m) => (m.id === "alex2" ? { ...m, opted_out_fun: 1 } : m))
  check(
    "Opting out on one Member row hides the entire Person's highlights",
    journeyBoard(jr, ["alex1"]).personal === undefined
  )
  check("Opted-out Trip Member receives no personal highlights", funBoard(second, "alex2").personal === undefined)
}

const date = "2026-01-01"
const pairNames = (members: readonly string[] | undefined) => members?.slice().sort().join("/")
const settle = (rows: TripRows, from_member: string, to_member: string, amount_minor: number) => {
  rows.settlements.push({ from_member, to_member, amount_minor })
}
const journey = (trips: TripRows[], merges: JourneyRows["merges"] = []): JourneyRows => ({
  journey: { token: "journey", name: "Journey", created_at: `${date}T00:00:00Z`, settle_currency: "USD" },
  trips,
  merges,
})

{
  const rows = wrappedTrip("reciprocal", [
    ["a", "A"],
    ["b", "B"],
    ["c", "C"],
    ["d", "D"],
  ])
  settle(rows, "a", "b", 5000)
  settle(rows, "b", "a", 5000)
  settle(rows, "a", "b", 5000)
  settle(rows, "b", "a", 5000)
  settle(rows, "c", "d", 100)
  settle(rows, "d", "c", 100)
  const { awards } = funBoard(rows)
  const money = awards.find((a) => a.title === "Money Couple")
  const transactional = awards.find((a) => a.title === "Transactional Couple")
  check(
    "Money Couple recognizes the gross Settlement leader, even when its displayed Balance is zero",
    money !== undefined &&
      pairNames(money.members) === "A/B" &&
      money.detail.includes("200.00 USD") &&
      /recorded/i.test(money.detail)
  )
  check(
    "Covering four Members beats awarding the stronger reciprocal pair twice",
    pairNames(transactional?.members) === "C/D" && /^settlements recorded both ways/i.test(transactional?.detail ?? "")
  )
  check("Selected awards are shown strongest first", money !== undefined && awards[0] === money)
  check("Settlements alone do not earn Clean Sweep", !awards.some((a) => a.title === "Clean Sweep"))
}

{
  const rows = wrappedTrip("recap-spotlights", [
    ["a", "A"],
    ["b", "B"],
    ["c", "C"],
    ["d", "D"],
  ])
  for (let i = 0; i < 4; i++) {
    settle(rows, "a", "b", 2500)
    settle(rows, "b", "a", 2500)
  }
  settle(rows, "c", "d", 9900)
  settle(rows, "d", "c", 9900)
  const jr = journey([rows])
  for (const [withViewer, withoutViewer] of [
    [funBoard(rows, "a"), funBoard(rows)],
    [journeyBoard(jr, ["a"]), journeyBoard(jr)],
  ] as const) {
    const page = withViewer.awards.find((a) => a.title === "Transactional Couple")
    const personalAwards = withViewer.personal?.awards ?? []
    const personal = personalAwards[0]
    const featured = withoutViewer.recap_award
    check("The page still chooses the reciprocal pair that covers more people", pairNames(page?.members) === "C/D")
    check(
      "Personal recap can spotlight the viewer's own award even when the page credits someone else",
      personal?.title === "Transactional Couple" && pairNames(personal.members) === "A/B"
    )
    check(
      "With no new titles, the personal recap keeps both qualifying awards",
      personalAwards.map((award) => award.title).join("/") === "Transactional Couple/Money Couple"
    )
    check(
      "Group recap can spotlight the strongest award even when the page doesn't select it",
      featured?.title === "Transactional Couple" && pairNames(featured.members) === "A/B"
    )
  }
}

{
  const first = wrappedTrip("outbound", [
    ["a1", "A"],
    ["b1", "B"],
    ["c1", "C"],
    ["d1", "D"],
  ])
  const second = wrappedTrip("return", [
    ["c2", "C"],
    ["d2", "D"],
  ])
  settle(first, "c1", "d1", 100)
  settle(second, "d2", "c2", 100)
  const rows = journey(
    [first, second],
    [
      { member_id: "c1", group_id: "c" },
      { member_id: "c2", group_id: "c" },
      { member_id: "d1", group_id: "d" },
      { member_id: "d2", group_id: "d" },
    ]
  )
  const crossTrip = journeyBoard(rows).awards
  check(
    "A single recorded Settlement qualifies for Money Couple",
    funBoard(second).awards.some((a) => a.title === "Money Couple")
  )
  check(
    "Opposite directions on separate Trips are not a Transactional Couple",
    crossTrip.some((a) => a.title === "Money Couple") && !crossTrip.some((a) => a.title === "Transactional Couple")
  )
  check(
    "Journey balance awards use the displayed net Balance rather than separate Trip Balances",
    funBoard(first).awards.some((a) => a.title === "Chief IOU Officer") &&
      !crossTrip.some((a) => a.title === "Chief IOU Officer")
  )
  settle(first, "a1", "b1", 100)
  settle(first, "b1", "a1", 100)
  const tied = journeyBoard(rows).awards
  const money = tied.filter((a) => a.title === "Money Couple")
  check(
    "Coverage can choose either tied gross leader, but Money Couple appears only once",
    money.length === 1 &&
      pairNames(money[0]?.members) === "C/D" &&
      pairNames(tied.find((a) => a.title === "Transactional Couple")?.members) === "A/B"
  )
}

{
  const rows = wrappedTrip("normalized", [
    ["a", "A"],
    ["b", "B"],
    ["c", "C"],
    ["d", "D"],
  ])
  for (let i = 0; i < 2; i++) {
    settle(rows, "a", "b", 10_001)
    settle(rows, "b", "a", 10_001)
    settle(rows, "c", "d", 10_000)
    settle(rows, "d", "c", 10_000)
  }
  for (const m of rows.members) {
    m.detail_views = m.id === "a" ? 8 : m.id === "b" ? 1 : 0
  }
  const { awards } = funBoard(rows)
  check(
    "A distinctive Receipt Auditor count outranks a near-tied gross money leader",
    awards[0]?.title === "The Receipt Auditor" &&
      pairNames(awards[0].members) === "A" &&
      awards.some((a) => a.title === "Money Couple")
  )
  for (const m of rows.members) {
    m.detail_views = m.id === "a" ? 1 : 0
  }
  check(
    "One view is sufficient for The Receipt Auditor",
    funBoard(rows).awards.some((a) => a.title === "The Receipt Auditor" && pairNames(a.members) === "A")
  )
  for (const m of rows.members) {
    m.detail_views = 0
  }
  check(
    "Zero views do not earn The Receipt Auditor",
    !funBoard(rows).awards.some((a) => a.title === "The Receipt Auditor")
  )
}

{
  const rows = wrappedTrip("support", [
    ["a", "A"],
    ["b", "B"],
    ["c", "C"],
    ["d", "D"],
  ])
  const receiptFirst = (views: number, otherViews: number, moneyRecords: number, otherGross: number) => {
    rows.settlements.length = 0
    // Keep the leading gross amount and net Balance fixed as the record count changes.
    const fromA = Math.floor(moneyRecords / 2)
    const fromB = moneyRecords - fromA
    for (let i = 0; i < fromA; i++) {
      settle(rows, "a", "b", 20_000 / fromA)
    }
    for (let i = 0; i < fromB; i++) {
      settle(rows, "b", "a", 20_000 / fromB)
    }
    settle(rows, "c", "d", otherGross / 2)
    settle(rows, "d", "c", otherGross / 2)
    for (const m of rows.members) {
      m.detail_views = m.id === "a" ? views : m.id === "b" ? otherViews : 0
    }
    const { awards } = funBoard(rows)
    const receipt = awards.findIndex((a) => a.title === "The Receipt Auditor")
    const money = awards.findIndex((a) => a.title === "Money Couple")
    return receipt < 0 || money < 0 ? undefined : receipt < money
  }
  // A lone Auditor at seven views is weaker than a 47.5%-ahead Money Couple;
  // the same Auditor at eight views is stronger.
  check(
    "Receipt Auditor reaches full support at eight views",
    receiptFirst(7, 0, 4, 21_000) === false && receiptFirst(8, 0, 4, 21_000) === true
  )
  check(
    "Extra views beyond eight do not strengthen the same proportional receipt lead",
    receiptFirst(8, 2, 4, 8000) === false && receiptFirst(12, 3, 4, 8000) === false
  )
  check(
    "Money Couple strength saturates at four records, not at a gross dollar amount",
    receiptFirst(8, 0, 3, 16_000) === true &&
      receiptFirst(8, 0, 4, 16_000) === false &&
      receiptFirst(8, 3, 4, 16_000) === true &&
      receiptFirst(8, 3, 8, 16_000) === true
  )
}

{
  const rows = wrappedTrip("many-titles", [
    ["a", "A"],
    ["b", "B"],
  ])
  const categories = ["Food", "Drinks", "Coffee", "Groceries", "Transport", "Lodging", "Activities", "Tickets"]
  categories.forEach((category, index) => {
    expense(
      rows,
      category,
      "a",
      [
        ["a", 200 + index],
        ["b", 100],
      ],
      category,
      date
    )
  })
  for (const { awards, personal } of [funBoard(rows, "a"), journeyBoard(journey([rows]), ["a"])]) {
    check(
      "A busy board shows at most seven cards and fills them with distinct titles",
      awards.length === 7 && new Set(awards.map((a) => a.title)).size === 7
    )
    const pageTitles = new Set(awards.map((award) => award.title))
    const recapTitles = new Set(personal?.awards.map((award) => award.title))
    check(
      "A personal recap with enough choices shows three distinct titles not on the page",
      recapTitles.size === 3 && [...recapTitles].every((title) => !pageTitles.has(title))
    )
  }
}

{
  const rows = wrappedTrip("recap-fallback", [["a", "A"]])
  expense(rows, "breakfast", "a", [["a", 100]], "Food", date)
  expense(rows, "dinner", "a", [["a", 100]], "Food", date)
  const { awards, personal } = funBoard(rows, "a")
  const pageTitles = new Set(awards.map((award) => award.title))
  check(
    "When only two recap titles are new, a page award fills the third slot",
    personal?.awards.map((award) => pageTitles.has(award.title)).join("/") === "false/false/true"
  )
}

{
  const first = wrappedTrip("namesakes", [
    ["a1", "Alex"],
    ["b", "Alex"],
  ])
  const second = wrappedTrip("alias", [["a2", "Alex"]])
  expense(first, "first-alex", "a1", [["a1", 100]], null, date)
  expense(first, "second-alex", "b", [["b", 100]], null, date)
  for (const m of first.members) {
    m.detail_views = m.id === "a1" ? 8 : 0
  }
  const rows = journey(
    [first, second],
    [
      { member_id: "a1", group_id: "viewer" },
      { member_id: "a2", group_id: "viewer" },
    ]
  )
  const isAuditor = (award: { title: string }) => award.title === "The Receipt Auditor"
  const actual = [funBoard(first, "a1"), journeyBoard(rows, ["a2"])]
  const namesakes = [funBoard(first, "b"), journeyBoard(rows, ["b"])]
  check(
    "Duplicate display names do not hide a personal award or give it to the wrong Member or Person",
    actual.every((board) => board.personal?.awards.some(isAuditor)) &&
      namesakes.every((board) => board.personal && !board.personal.awards.some(isAuditor))
  )
}

{
  const first = wrappedTrip("group-meal", [
    ["a1", "A"],
    ["b", "B"],
    ["c", "C"],
    ["d", "D"],
  ])
  const second = wrappedTrip("privacy", [["a2", "A alias"]])
  expense(
    first,
    "meal",
    "b",
    [
      ["a1", 1000],
      ["b", 2000],
      ["c", 3000],
      ["d", 4000],
    ],
    "Food",
    date
  )
  for (const m of [...first.members, ...second.members]) {
    if (m.id === "a2" || m.id === "d") {
      m.opted_out_fun = 1
    }
  }
  const rows = journey(
    [first, second],
    [
      { member_id: "a1", group_id: "a" },
      { member_id: "a2", group_id: "a" },
    ]
  )
  const board = journeyBoard(rows, ["a1"])
  check(
    "Opting out of one alias hides the Person from award and review rows, not from the group total",
    board.personal === undefined &&
      board.review?.total === "100.00 USD" &&
      board.review.members
        .map((m) => m.name)
        .sort()
        .join("/") === "B/C" &&
      board.awards.every((a) => a.members.every((name) => name === "B" || name === "C"))
  )
  check(
    "A four-person meal does not become Table for Two after opt-outs",
    !board.awards.some((a) => a.title === "Table for Two")
  )
}

{
  const rows = wrappedTrip("unassigned", [
    ["a", "A"],
    ["z", "Z"],
  ])
  expense(rows, "partially assigned", "a", [["a", 100]], null, date, "CAD", 0.501)
  expense(rows, "other", "z", [["z", 100]], "Food", date, "CAD", 0.504)
  const bill = rows.expenses[0]
  if (bill) {
    bill.total_minor = 300
  }
  for (const { review } of [funBoard(rows), journeyBoard(journey([rows]))]) {
    check(
      "Review totals include the entire converted bill, with uncategorized spend labeled",
      review?.total === "2.01 USD" &&
        review.categories[0]?.cat === "Uncategorized" &&
        review.biggest?.name === "partially assigned" &&
        review.biggest.total === "1.50 USD"
    )
    check(
      "Review people sort by unrounded Shares, even when the displayed amounts match",
      review?.members.map((m) => `${m.name}:${m.consumed}`).join("/") === "Z:0.50 USD/A:0.50 USD"
    )
  }
}

{
  const rows = wrappedTrip("paid-share", [
    ["a", "A"],
    ["b", "B"],
  ])
  expense(
    rows,
    "shared bill",
    "a",
    [
      ["a", 100],
      ["b", 100],
    ],
    null,
    date
  )
  const outstanding = funBoard(rows).awards
  check(
    "An outstanding displayed Balance earns IOU but does not earn Clean Sweep",
    outstanding.some((a) => a.title === "Chief IOU Officer") && !outstanding.some((a) => a.title === "Clean Sweep")
  )
  const debtor = rows.participants["shared bill"]?.find((p) => p.member_id === "b")
  if (debtor) {
    debtor.paid = 1
  }
  for (const { awards } of [funBoard(rows), journeyBoard(journey([rows]))]) {
    check(
      "An actual shared debt marked Paid earns Clean Sweep without a Settlement",
      awards.some((a) => a.title === "Clean Sweep") && !awards.some((a) => a.title === "Chief IOU Officer")
    )
    check(
      "Clean Sweep includes the people who cleared the shared debt",
      pairNames(awards.find((a) => a.title === "Clean Sweep")?.members) === "A/B"
    )
  }
}

process.exit(failed)
