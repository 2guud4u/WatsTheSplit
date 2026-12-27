import type { Award, TripReview, WrappedPersonal } from "../shared/wire.ts"
import type { Amount, PersonStats, TripStats } from "./stats.ts"

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const categories = (values: ReadonlyMap<string, Amount>) =>
  [...values]
    .map(([cat, amount]) => ({ cat, units: amount.units }))
    .sort((a, b) => b.units - a.units || byKey(a.cat, b.cat))
const daily = (values: ReadonlyMap<string, number>) =>
  [...values].map(([day, units]) => ({ day, units })).sort((a, b) => byKey(a.day, b.day))

function busiestDay(days: TripReview["daily"], format: (units: number) => string) {
  let best: TripReview["daily"][number] | undefined
  for (const day of days) {
    if (!best || day.units > best.units) {
      best = day
    }
  }
  return best ? { date: best.day, total: format(best.units) } : null
}

/** Group spending uses Expense Totals; individual spending uses assigned Shares. */
export function review(st: TripStats, format: (units: number) => string): TripReview {
  let largestName = ""
  let max = -Infinity
  let bestId = ""
  for (const [id, expense] of st.expenses) {
    if (expense.units === null || expense.units < max || (expense.units === max && id >= bestId)) {
      continue
    }
    max = expense.units
    bestId = id
    largestName = expense.name
  }
  const days = daily(st.daily)
  const members = [...st.people]
    .filter(([, p]) => p.spent.units > 0 || p.paid.units > 0)
    .sort(([a, p], [b, q]) => q.spent.units - p.spent.units || byKey(a, b))
    .map(([, p]) => ({
      name: p.name,
      consumed: format(p.spent.units),
      covered: format(p.paid.units),
      count: p.splitCount,
    }))
  return {
    total: format(st.totalSpend),
    expenseCount: st.expenses.size,
    missingRateCount: st.missingRateCount,
    currencies: [...st.currencies].sort(byKey),
    biggest: max === -Infinity ? null : { name: largestName, total: format(max) },
    biggestDay: busiestDay(days, format),
    categories: categories(st.categories),
    members,
    daily: days,
  }
}

/** No personal view without attributable activity or a selected award. */
export function personalReview(
  person: PersonStats,
  format: (units: number) => string,
  awards: Award[]
): WrappedPersonal | undefined {
  if (!person.splitCount && !person.paid.units && awards.length === 0) {
    return undefined
  }
  const share = person.spent.units > 0 ? format(person.spent.units) : null
  const paid = person.paid.units > 0 ? format(person.paid.units) : null
  const byCategory = categories(person.categories)
  const category = byCategory[0]
  const days = daily(person.daily)
  return {
    share,
    paid,
    count: person.splitCount,
    category: category ? { name: category.cat, amount: format(category.units) } : null,
    categories: byCategory,
    daily: days,
    day: busiestDay(days, format),
    awards,
  }
}
