import React, { useEffect, useRef, useState } from "react"
import { CURRENCY_COUNTRIES, flag } from "../utils/format.ts"

// Searchable currency select: matches code or country name.
export function CurrencyPicker({
  id,
  value,
  options,
  onChange,
  placeholder = "— pick —",
}: {
  id?: string
  value: string
  options: string[]
  onChange: (code: string) => void
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const ref = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    inputRef.current?.focus()
    const onDoc = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener("mousedown", onDoc)
    return () => document.removeEventListener("mousedown", onDoc)
  }, [open])

  const needle = q.trim().toLowerCase()
  const filtered = !needle
    ? options
    : options.filter(
        (c) => c.toLowerCase().includes(needle) || (CURRENCY_COUNTRIES[c] ?? "").toLowerCase().includes(needle)
      )

  return (
    <div className="currency-picker" ref={ref}>
      <button
        id={id}
        type="button"
        aria-expanded={open}
        className={`currency-btn${value ? "" : " muted"}`}
        onClick={() => {
          setOpen(!open)
          setQ("")
        }}
      >
        {value ? `${flag(value)} ${value}` : placeholder} <span className="caret">▾</span>
      </button>
      {open && (
        <div className="currency-pop">
          <input
            ref={inputRef}
            className="currency-search"
            aria-label="Filter currencies"
            placeholder="currency or country…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filtered.length) {
                onChange(filtered[0] ?? "")
                setOpen(false)
              }
              if (e.key === "Escape") {
                setOpen(false)
              }
            }}
          />
          <div className="currency-list">
            {filtered.map((c) => (
              <button
                key={c}
                type="button"
                className={`currency-opt${c === value ? " active" : ""}`}
                onClick={() => {
                  onChange(c)
                  setOpen(false)
                }}
              >
                <span className="currency-code">
                  {flag(c)} {c}
                </span>
                <span className="currency-name">{CURRENCY_COUNTRIES[c] ?? ""}</span>
              </button>
            ))}
            {filtered.length === 0 && <div className="muted currency-none">no match</div>}
          </div>
        </div>
      )}
    </div>
  )
}
