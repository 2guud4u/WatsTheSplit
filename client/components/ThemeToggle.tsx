import { useEffect, useState } from "react"
import { Icon } from "./Icon.tsx"

const KEY = "wts_theme"
type Theme = "light" | "dark"

function initialTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === "light" || saved === "dark") {
      return saved
    }
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark"
    }
  } catch {
    // storage unavailable
  }
  return "light"
}

/** Floating bottom-right light/dark toggle that persists choice in localStorage. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const dark = theme === "dark"

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) {
      meta.setAttribute("content", dark ? "#0b192c" : "#dff3ff")
    }
  }, [theme, dark])

  const toggle = () => {
    const next: Theme = dark ? "light" : "dark"
    setTheme(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // storage unavailable
    }
  }

  return (
    <button
      type="button"
      className="theme-toggle"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Light mode" : "Dark mode"}
      onClick={toggle}
    >
      <Icon name={dark ? "sun" : "moon"} />
    </button>
  )
}
