import type React from "react"

// Title row with a "← back" link, used at the top of every screen.
export function PageHead({ title, back }: { title: React.ReactNode; back: { href: string; label: string } }) {
  return (
    <div className="inline-row" style={{ justifyContent: "space-between" }}>
      <h1 style={{ marginBottom: 4 }}>{title}</h1>
      <a href={back.href} className="muted">
        ← {back.label}
      </a>
    </div>
  )
}

/** View navigation with an optional first-visit badge. */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
  highlight,
}: {
  value: T
  onChange: (t: T) => void
  tabs: readonly (readonly [T, string])[]
  highlight?: T
}) {
  return (
    <div className="tabs">
      {tabs.map(([k, label]) => (
        <button
          type="button"
          key={k}
          aria-label={k === highlight ? `${label}, new` : undefined}
          aria-pressed={value === k}
          className={value === k ? "active" : ""}
          onClick={() => onChange(k)}
        >
          {label}
          {k === highlight && <span className="tab-new">New</span>}
        </button>
      ))}
    </div>
  )
}
