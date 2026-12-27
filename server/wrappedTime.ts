const DAY_MS = 86_400_000

export function tripWrappedCutoff(endDate: unknown): number | null {
  if (typeof endDate !== "string" || endDate.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return null
  }
  const midnight = Date.parse(`${endDate}T00:00:00.000Z`)
  // Date.parse can normalize an impossible date into the next month.
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== endDate) {
    return null
  }
  return midnight + DAY_MS
}
