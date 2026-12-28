import type { ReactNode } from "react"
import { useEffect, useRef, useState } from "react"
import { Modal } from "./Modal.tsx"

/** The settings popup shell shared by Trip and Journey: a scannable list of
 * rows, each showing its current value. The title and footer stick to the panel
 * edges while the body scrolls between them. */
export function SettingsModal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <Modal title={title} onClose={onClose} className="settings-modal">
      {children}
      <div className="modal-btns">
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  )
}

/** One card of rows, its heading outside so it never reads as a row. The first
 * group goes untitled: the modal title covers it. */
export function SettingsSection({
  title,
  note,
  children,
}: {
  title?: string
  /** a condition on the whole group, e.g. what it is waiting for */
  note?: string
  children: ReactNode
}) {
  return (
    <section className="settings-section">
      {title && <h4 className="settings-heading">{title}</h4>}
      {note && <p className="muted settings-note">{note}</p>}
      <div className="settings-group">{children}</div>
    </section>
  )
}

/** A row that opens in place to its editor. Rows share a <details> name, so
 * opening one closes the last; the editor mounts on open, so it always starts
 * from the saved value. */
export function SettingsRow({
  label,
  value,
  danger,
  children,
}: {
  label: string
  value?: ReactNode
  danger?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  // the row above may have just collapsed, or the editor may run past the fold
  useEffect(() => {
    if (open) {
      ref.current?.scrollIntoView({ block: "nearest" })
    }
  }, [open])
  return (
    <details ref={ref} name="settings-row" className="settings-row" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className={danger ? "settings-line danger" : "settings-line"}>
        <span className="settings-label">{label}</span>
        {value !== undefined && <span className="settings-value">{value}</span>}
      </summary>
      {open && <div className="settings-editor">{children}</div>}
    </details>
  )
}

/** A row that doesn't open: a fixed value, or a control that saves on change
 * (`control` makes the whole row its label, and so its tap target). */
export function SettingsLine({
  label,
  sub,
  control,
  children,
}: {
  label: string
  sub?: ReactNode
  control?: boolean
  children: ReactNode
}) {
  const Tag = control ? "label" : "div"
  return (
    <Tag className="settings-row settings-line">
      <span className="settings-label">
        {label}
        {sub && <span className="muted settings-sub">{sub}</span>}
      </span>
      {control ? children : <span className="settings-value">{children}</span>}
    </Tag>
  )
}
