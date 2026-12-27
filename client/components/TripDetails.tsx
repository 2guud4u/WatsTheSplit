import type { TripView as TripData } from "../services/api.ts"

// Quote the rate from the side worth more than one: "1 USD ≈ 33.07 TWD" reads
// at a glance, "1 TWD ≈ 0.0302398 USD" doesn't.
function rateLine(trip: string, settle: string, rate: number): string {
  const [one, other, value] = rate >= 1 ? [trip, settle, rate] : [settle, trip, 1 / rate]
  return `1 ${one} ≈ ${value.toLocaleString(undefined, { maximumSignificantDigits: 4 })} ${other}`
}

/** The folded extras under the trip's HeaderTag: today's rate, its Journey, the password note. */
export function TripDetails({ data }: { data: TripData }) {
  const { trip, journey, current_rate: current, fx_timestamp: updated } = data
  const converts = trip.trip_currency !== trip.settle_currency
  if (!converts && !journey && !trip.has_password) {
    return null
  }
  return (
    <details className="expand">
      <summary>Trip details</summary>
      <dl className="trip-details">
        {converts && (
          <div>
            <dt>Today&apos;s rate</dt>
            <dd>
              {current ? rateLine(trip.trip_currency, trip.settle_currency, current.rate) : "No exchange rate yet"}
              {current && updated && (
                <span className="muted">
                  Updated {new Date(updated).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}.
                  Each expense keeps the rate it was added with.
                </span>
              )}
            </dd>
          </div>
        )}
        {journey && (
          <div>
            <dt>Journey</dt>
            <dd>
              <a href={`#/j/${journey.token}`}>{journey.name}</a>
            </dd>
          </div>
        )}
        {trip.has_password && (
          <div>
            <dt>Password</dt>
            <dd>On. The invite link already includes it.</dd>
          </div>
        )}
      </dl>
    </details>
  )
}
