// Wrapped board composition: pick() must guarantee >=1 duo + >=1 group
// award whenever candidates exist, and never exceed the 7-card cap.
import type { JourneyRows, TripRows } from "../server/ledger.ts"
import { type Award, funBoard, journeyBoard, pick } from "../server/wrapped.ts"

let failed = 0
const check = (name: string, cond: boolean, extra?: unknown) => {
  if (cond) {
    console.log("  ok ", name)
    return
  }
  console.log("  ✗  ", name, extra ?? "")
  failed = 1
}
const solo = (i: number, score = 30) => ({ emoji: "s", title: `solo${i}`, members: [`m${i}`], detail: "", score })
const duo = (i: number, score = 10) => ({
  emoji: "d",
  title: `duo${i}`,
  members: [`m${i}`, `x${i}`],
  detail: "",
  score,
})
const grp = (i: number, score = 10) => ({
  emoji: "g",
  title: `grp${i}`,
  members: [`m${i}`, `x${i}`, `y${i}`],
  detail: "",
  score,
})

// 10 strong solo majors + weak duo/group -> reservations still surface
{
  const pool: Award[] = Array.from({ length: 10 }, (_, i) => solo(i, 30 - i))
  pool.push(duo(0, 5), grp(0, 4))
  const b = pick(pool, 8)
  check(
    "duo reserved",
    b.some((a) => a.members.length === 2),
    b.map((a) => a.title)
  )
  check(
    "group reserved",
    b.some((a) => a.members.length !== 1),
    b.map((a) => a.title)
  )
  check("cap 7", b.length === 7)
}
// no group candidate -> duo still reserved, board fills from solos
{
  const b = pick([solo(0), solo(1), solo(2), duo(0)], 4)
  check(
    "duo only still reserved",
    b.some((a) => a.members.length === 2)
  )
  check("no phantom group", !b.some((a) => a.members.length > 2))
}
// small board: everything fits, reservation doesn't reorder the top solo
{
  const b = pick([solo(0, 30), duo(0, 5), grp(0, 4)], 3)
  check("all picked", b.length === 3)
}
// 2-person trip: duo award doubles as the "group" slot (members.length !== 1)
{
  const b = pick([solo(0), solo(1), duo(0)], 2)
  check(
    "small board keeps duo",
    b.some((a) => a.members.length === 2)
  )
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
  category: string,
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
      ["other", 17000],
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
    trip.personal?.paid === "100.00 USD" && trip.personal.count === 2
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
    "Trip skips only expenses without an effective Locked Rate",
    trip.review?.missingRateCount === 1 && trip.review.expenseCount === 2
  )
  check(
    "Trip keeps ambiguous award labels out of personal highlights",
    trip.personal?.awards.length === 0 && trip.awards.some((a) => a.members.includes("Alex"))
  )
  check("Unclaimed viewers receive no personal highlights", funBoard(first).personal === undefined)
  const emptyTrip = wrappedTrip("empty", [["empty-member", "Alex"]])
  check(
    "A Member with no Shares receives no personal highlights",
    funBoard(emptyTrip, "empty-member").personal === undefined
  )
  const unique = funBoard(second, "alex2")
  const earned = unique.awards.filter((a) => a.members.includes("Alex"))
  check(
    "Personal highlights include every earned board award in order, and no other awards",
    earned.length > 1 &&
      unique.personal?.awards.length === earned.length &&
      unique.personal.awards.every((award, index) => award === earned[index])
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
    merged.personal?.share === "75.00 USD" && merged.personal.paid === "150.00 USD" && merged.personal.count === 3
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
    merged.review?.missingRateCount === 2 && merged.review.expenseCount === 3 && merged.review.total === "330.00 USD"
  )
  check("Journey keeps duplicate Person labels out of personal awards", merged.personal?.awards.length === 0)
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

process.exit(failed)
