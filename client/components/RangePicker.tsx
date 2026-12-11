import React from "react"
import type { DateRange } from "react-day-picker"
import { DayPicker } from "react-day-picker"
import { parseDay } from "../utils/format.ts"

// During pointer capture e.target stays on the wrapper; hit-test instead.
const dayAt = (e: React.PointerEvent): Date | null => {
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-day]")
  const ds = el?.getAttribute("data-day")
  return ds ? parseDay(ds) : null
}

// Drag-to-select range picker over react-day-picker. A plain click starts or
// finishes a range; a drag across days commits immediately on pointerup. In
// range mode. Dates are compared at day granularity.
export function RangePicker({
  value,
  onChange,
  onCommit,
}: {
  value: DateRange | undefined
  onChange: (r: DateRange | undefined) => void
  onCommit?: (r: DateRange | undefined) => void
}) {
  const start = React.useRef<Date | null>(null)
  const moved = React.useRef(false)
  const suppress = React.useRef(false) // swallow the click DayPicker fires after pointerup

  const onDown = (e: React.PointerEvent) => {
    const d = dayAt(e)
    if (!d) {
      return
    }
    start.current = d
    moved.current = false
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    const s = start.current
    if (!s) {
      return
    }
    const d = dayAt(e)
    if (!d || d.getTime() === s.getTime()) {
      return
    }
    moved.current = true
    onChange(s <= d ? { from: s, to: d } : { from: d, to: s })
  }
  const onUp = (e: React.PointerEvent) => {
    const s = start.current
    start.current = null
    if (!s) {
      return
    }
    suppress.current = true
    if (moved.current) {
      moved.current = false
      onCommit?.(value)
      return
    }
    // Plain click: finish a pending range, else start a new one.
    let next: DateRange | undefined
    if (value?.from && !value.to && s.getTime() !== value.from.getTime()) {
      next = s > value.from ? { from: value.from, to: s } : { from: s, to: value.from }
    } else {
      next = { from: s, to: undefined }
    }
    onChange(next)
    onCommit?.(next)
  }

  return (
    <div
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      style={{ touchAction: "pan-y" }}
    >
      <DayPicker
        mode="range"
        selected={value}
        defaultMonth={value?.from ?? value?.to}
        weekStartsOn={1}
        onSelect={(r) => {
          if (suppress.current) {
            suppress.current = false
            return
          }
          onChange(r)
        }}
      />
    </div>
  )
}
