import type { ReactNode } from "react"
import { useEffect, useRef } from "react"
import { Icon } from "./Icon.tsx"

/** The bar at the top of every inner screen: back on the left, the screen's
 * actions on the right. Pass `title` on screens without a HeaderTag. */
export function PageHead({
  title,
  back,
  children,
}: {
  title?: ReactNode
  back: { href: string; label: string }
  children?: ReactNode
}) {
  return (
    <>
      <div className="page-bar">
        <a href={back.href}>
          <Icon name="back" />
          <span>{back.label}</span>
        </a>
        {children}
      </div>
      {title && <h1>{title}</h1>}
    </>
  )
}

/** View navigation with an optional first-visit badge. The active tab joins the
 * card rendered right after it. */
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
  // The strip scrolls sideways on phones; a remembered tab can start off-screen.
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // braces matter: newer Chrome returns a Promise here, which React would call as a cleanup
    active.current?.scrollIntoView({ inline: "center", block: "nearest" })
  }, [value])
  return (
    <div className="page-tabs">
      {tabs.map(([k, label]) => (
        <button
          type="button"
          key={k}
          ref={value === k ? active : undefined}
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
