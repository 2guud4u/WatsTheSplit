import { type ReactNode, useState } from "react"

/** The settings popup shell shared by Trip and Journey: the wide modal, its
 * title, and the footer Close. The body is a flat list of SettingsSections. */
export function SettingsModal({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal modal-wide settings-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Settings</h3>
        {children}
        <div className="modal-btns">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

/** One labelled group of fields inside the settings modal. */
export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h4 className="settings-heading">{title}</h4>
      {children}
    </section>
  )
}

/** The collapsed destructive action: a titled last group whose trigger expands
 * in place into the type-the-name confirmation. */
export function DangerZone({
  trigger,
  verb,
  name,
  confirmLabel,
  hint,
  onConfirm,
}: {
  trigger: string
  /** the confirm verb used in the placeholder: `Type "<name>" to <verb>` */
  verb: string
  name: string
  confirmLabel: string
  hint?: string
  onConfirm: (typed: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  return (
    <section className="settings-section">
      <h4 className="settings-heading danger">Danger zone</h4>
      {hint && <p className="muted">{hint}</p>}
      {open ? (
        <div className="inline-row end">
          <input
            className="full-width"
            value={typed}
            placeholder={`Type "${name}" to ${verb}`}
            onChange={(e) => setTyped(e.target.value)}
          />
          <button
            className="link"
            onClick={() => {
              setOpen(false)
              setTyped("")
            }}
          >
            Cancel
          </button>
          <button className="danger" disabled={typed !== name} onClick={() => onConfirm(typed)}>
            {confirmLabel}
          </button>
        </div>
      ) : (
        <div className="inline-row end">
          <button className="danger" onClick={() => setOpen(true)}>
            {trigger}
          </button>
        </div>
      )}
    </section>
  )
}
