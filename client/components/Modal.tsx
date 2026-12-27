import type { ReactNode } from "react"
import { useEffect, useId, useRef } from "react"

/** The app's one dialog shell. Every modal is this: a dimmed, blurred scrim that
 * closes on backdrop click, and a centered panel that owns the dialog semantics
 * (role, aria-modal, labelledby its title), an Escape-to-close key handler, a
 * focus trap with restore-on-close, a body scroll-lock while open, and a gentle
 * entrance animation (reduced-motion aware). Callers pass only the title and
 * body; the scrim, stopPropagation, and key handling all live here. */
export function Modal({
  title,
  onClose,
  wide,
  className,
  labelledBy,
  children,
}: {
  title?: ReactNode
  onClose: () => void
  /** the wide variant (560px) for the date picker and payment fields */
  wide?: boolean
  /** extra classes on the panel, e.g. "settings-modal" for the sticky shell */
  className?: string
  /** id of an external element to label the dialog with, instead of `title` */
  labelledBy?: string
  children: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const labelledByAttr = labelledBy ?? (title !== null && title !== undefined ? titleId : undefined)

  // Escape closes; Tab is trapped inside the panel. Capture phase so nested
  // handlers (a form's Enter, a chip's keydown) can't swallow the keys first.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key !== "Tab") {
        return
      }
      const panel = panelRef.current
      if (!panel) {
        return
      }
      const focusables = [
        ...panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea, input, select, summary, [tabindex]:not([tabindex="-1"])'
        ),
      ].filter((el) => el.offsetParent !== null || el === document.activeElement)
      if (focusables.length === 0) {
        return
      }
      const first = focusables[0]!
      const last = focusables.at(-1)!
      const active = document.activeElement
      if (e.shiftKey && (active === first || !panel.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener("keydown", onKey, true)
    return () => document.removeEventListener("keydown", onKey, true)
  }, [onClose])

  // Lock body scroll while open, and restore focus to whatever opened the modal.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow
    const prevFocus = document.activeElement as HTMLElement | null
    document.body.style.overflow = "hidden"
    const panel = panelRef.current
    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
      ;(first ?? panel).focus()
    }
    return () => {
      document.body.style.overflow = prevOverflow
      prevFocus?.focus?.()
    }
  }, [])

  return (
    <div className="modal-bg" onClick={onClose}>
      <div
        tabIndex={-1}
        ref={panelRef}
        className={["modal", wide ? "modal-wide" : "", className].filter(Boolean).join(" ")}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledByAttr}
        onClick={(e) => e.stopPropagation()}
      >
        {title !== null && title !== undefined && (
          <h3 id={titleId} className="modal-title">
            {title}
          </h3>
        )}
        {children}
      </div>
    </div>
  )
}
