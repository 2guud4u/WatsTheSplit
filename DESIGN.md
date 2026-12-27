---
name: WatsTheSplit
description: Split trip expenses with friends — link-first, no sign-in wall, locked exchange rates.
theme: Sticker Suitcase
colors:
  fg: "#10284a"
  muted: "#3b5978"
  border: "#b8dbf2"
  surface: "#ffffff"
  bg: "#dff3ff"
  suitcase: "#0d62ad"
  suitcase-dark: "#094a84"
  accent: "#ffcf33"
  accent-hover: "#f2be1a"
  accent-shadow: "#d9a70a"
  accent-tint: "#fff4cc"
  link: "#0d62ad"
  tab: "#b9e0f8"
  success: "#167a4c"
  error: "#c22b23"
  chip: "#eaf6ff"
  pie-1: "#ff8d78"
  pie-2: "#7fdca4"
  pie-3: "#ffcf33"
  pie-4: "#8cc8ff"
  pie-5: "#d4a6ff"
  pie-6: "#ffb057"
  accent-ink: "#10284a"
  snack-ok: "#7fdca4"
  snack-bad: "#ff8d78"
  sticker-coral: "#ff6f59"
typography:
  display:
    fontFamily: "'Titan One', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "36px"
    fontWeight: 400
    lineHeight: 1.08
  h1:
    fontFamily: "'Titan One', -apple-system, BlinkMacSystemFont, sans-serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 1.08
  h2:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 700
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
rounded:
  sm: "10px"
  md: "14px"
  lg: "18px"
  suitcase: "30px"
  pill: "999px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.pill}"
    padding: "10px 12px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.pill}"
    padding: "10px 12px"
  button-default:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.sm}"
    padding: "10px 12px"
  card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.fg}"
    rounded: "{rounded.lg}"
    padding: "16px"
  chip:
    backgroundColor: "{colors.chip}"
    textColor: "{colors.fg}"
    rounded: "{rounded.pill}"
    padding: "5px 12px 5px 6px"
  tab-active:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.link}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  tab-default:
    backgroundColor: "{colors.tab}"
    textColor: "{colors.muted}"
    rounded: "{rounded.md}"
    padding: "10px 14px"
  snack:
    backgroundColor: "{colors.fg}"
    textColor: "{colors.bg}"
    rounded: "{rounded.pill}"
    padding: "11px 18px"
---

# Design System — Sticker Suitcase

WatsTheSplit uses the **Sticker Suitcase** visual world: a crisp sky-blue ground (`#dff3ff`), deep navy ink (`#10284a`), white sticker cards, a cobalt-blue suitcase header (`#0d62ad`) with rotated currency stickers (`#ffcf33` and `#ff6f59`), folder-style page tabs (`#b9e0f8` → `#ffffff`), and **Titan One** display typography paired with the system UI sans for readable, high-contrast numbers and body copy.

## Tokens & Surfaces

- **Ground (`--bg`)**: `#dff3ff` (sky blue)
- **Card / Active Tab (`--surface`)**: `#ffffff`
- **Suitcase Header (`--suitcase`)**: `#0d62ad` with `#094a84` base edge and `#10284a` top handle
- **Ink (`--fg`)**: `#10284a` (deep navy; never pure `#000`)
- **Muted (`--muted`)**: `#3b5978`
- **Primary CTA (`--accent`)**: `#ffcf33` (sun yellow) with `#10284a` bold ink (`9.99:1` contrast)
- **Links (`--link`)**: `#0d62ad` on light surfaces; `#ffcf33` or `#ffffff` inside the cobalt suitcase
- **Avatars & Wrapped Donut (`--pie-1`..`--pie-6`)**: Coral `#ff8d78`, Mint `#7fdca4`, Sun `#ffcf33`, Sky `#8cc8ff`, Lilac `#d4a6ff`, Tangerine `#ffb057` — all paired with `#10284a` ink (`6.5:1`–`10:1` contrast).

## Key Components

- **Suitcase Header (`HeaderTag`)**: Cobalt suitcase with top handle, Titan One title, rotated currency stickers (`TWD` yellow rounded-rect, `USD` coral pill) joined by a dashed white paper-plane trail, and an optional `Trip details` disclosure.
- **Page Bar (`PageHead`)**: Top navigation row with back link (`< Home` / `< Trip`) on the left and `Invite` / `Settings` actions on the right.
- **Folder Tabs (`Tabs`)**: `.page-tabs` sit flush against the `.card` below; inactive tabs are sky `#b9e0f8`, the active tab is `#ffffff` and merges into the card.
- **Sticker Avatars (`Avatar`)**: `Titan One` initial on a candy-colored sticker that alternates between rounded-square (`-4deg`) and circle (`+5deg`).
- **Accessibility**: Target WCAG 2.2 AA, `16px` inputs on coarse pointers to prevent iOS auto-zoom, `44px` minimum touch targets on mobile, and full `prefers-reduced-motion` support.
