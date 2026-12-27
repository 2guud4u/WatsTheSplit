import type { ReactNode } from "react"

function PaperPlane() {
  return (
    <svg className="tag-plane" viewBox="0 0 100 44" aria-hidden="true">
      <path className="tag-plane-trail" d="M4 32C20 40 42 38 50 22 55 11 44 3 39 12 34 23 54 32 74 23" />
      <path className="tag-plane-body" d="M73 14l24-7-13 22-3-9z" />
    </svg>
  )
}

/** The luggage tag at the top of Home, a Trip, and a Journey: a name, plus the
 * currency route when there is one (what you spend in → what you settle in). */
export function HeaderTag({
  title,
  dates,
  route,
  children,
}: {
  title: string
  dates?: string
  route?: { from: string; to: string; caption: string }
  children?: ReactNode
}) {
  return (
    <header className="tag">
      <h1>{title}</h1>
      {dates && <p>{dates}</p>}
      {route && (
        <>
          {/* the caption says the same thing in words, so screen readers skip the big codes */}
          <div className="tag-route" aria-hidden="true">
            <span>{route.from}</span>
            {route.from !== route.to && (
              <>
                <PaperPlane />
                <span>{route.to}</span>
              </>
            )}
          </div>
          <p>{route.caption}</p>
        </>
      )}
      {children}
    </header>
  )
}
