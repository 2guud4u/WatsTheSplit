---

name: WatsTheSplit
description: Split trip expenses with friends — link-first, no sign-in wall, locked exchange rates.
colors:
fg: "#3d362e"
muted: "#756b5e"
border: "#e5ded2"
surface: "#fdfbf7"
bg: "#f4f0e8"
accent: "#a45c40"
accent-hover: "#8d4a2e"
accent-tint: "#f3e4dc"
success: "#7a9b6d"
error: "#c0534a"
chip: "#efe9dd"
pie-1: "#b56a4c"
pie-2: "#7a9b6d"
pie-3: "#c9a227"
pie-4: "#6a8fb5"
pie-5: "#9b6fa5"
pie-6: "#5f9ea0"
typography:
body:
fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
fontSize: "15px"
lineHeight: 1.45
h1:
fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
fontSize: "24px"
fontWeight: 700
letterSpacing: "-0.02em"
h2:
fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif"
fontSize: "13px"
fontWeight: 600
letterSpacing: "0.04em"
rounded:
sm: "8px"
md: "10px"
lg: "14px"
pill: "999px"
spacing:
xs: "4px"
sm: "8px"
md: "12px"
lg: "16px"
xl: "20px"
components:
button-primary:
backgroundColor: "{colors.accent}"
textColor: "{colors.surface}"
rounded: "{rounded.md}"
padding: "10px 12px"
button-primary-hover:
backgroundColor: "{colors.accent-hover}"
textColor: "{colors.surface}"
button-default:
backgroundColor: "{colors.surface}"
textColor: "{colors.fg}"
rounded: "{rounded.md}"
padding: "10px 12px"
button-link:
backgroundColor: "transparent"
textColor: "{colors.accent}"
input:
backgroundColor: "{colors.surface}"
textColor: "{colors.fg}"
rounded: "{rounded.md}"
padding: "10px 12px"
card:
backgroundColor: "{colors.surface}"
rounded: "{rounded.lg}"
padding: "16px"
chip:
backgroundColor: "{colors.chip}"
textColor: "{colors.fg}"
rounded: "{rounded.pill}"
tab-active:
backgroundColor: "{colors.accent}"
textColor: "{colors.surface}"
rounded: "{rounded.pill}"
tab-default:
backgroundColor: "{colors.surface}"
textColor: "{colors.muted}"
rounded: "{rounded.pill}"
snack:
backgroundColor: "#2e2a24"
textColor: "#f6f1e8"
rounded: "{rounded.lg}"
padding: "11px 18px"
---

# Design System: WatsTheSplit

## Overview

**Creative North Star: "The Field Notebook"**

WatsTheSplit is a warm, earthy tool for friends splitting costs on a trip — the
visual equivalent of a well-worn field notebook: paper-toned surfaces, a single
terracotta accent that marks every actionable thing, and type that stays out of
the way of the money. The system is quiet by design. There is one accent color
and it does all the work; everything else recedes into sand, cream, and a
muted-warm neutral ramp so that amounts, names, and balances are the loudest
things on screen.

The density is phone-first: a single 620px column, 16px gutters, and controls
that grow to 16px text and larger padding on coarse pointers. Depth is
ambient, never structural — one soft shadow vocabulary, tonal layering via
border and chip tones, and no hard edges anywhere. The whole system reads as
one material: warm paper with a single ink.

**Key Characteristics:**

- One accent (`--accent` terracotta) carries every primary action, link, active
  state, and focus ring. No secondary accent exists.
- Surfaces are layered by tone, not shadow: `--bg` page → `--surface` cards →
  `--chip` inset fields and chips.
- Type is the system font stack at 15px body; hierarchy comes from weight,
  size, and the uppercase muted `h2` label, not from a display font.
- Corners are generous and consistent: 14px cards, 10px controls, 999px pills.
- Money is always tabular-nums and right-aligned; color (success green / error
  red) signals direction, never decoration.

## Colors

A muted earth/sand palette: one warm terracotta accent on a paper-toned
neutral ramp, with two semantic signals (sage green, clay red) and a six-hue
earthy chart palette for the Wrapped donut.

### Primary

- **Terracotta** (`#a45c40`): the only accent. Primary buttons, links, active
  tab fill, focus rings, checkboxes, the avatar default, the "details" and
  "Other pairs" expand links, and the Wrapped progress current segment. Its
  rarity is the point — when everything actionable is terracotta, nothing else
  needs to shout.
- **Terracotta Hover** (`#8d4a2e`): the pressed/darker state of the accent on
  primary buttons. Never used as a standalone color.
- **Terracotta Tint** (`#f3e4dc`): the accent at low opacity — the `tab-new`
  "New" badge background and the selected Wrapped legend row. A whisper of the
  accent, never a fill for large areas.

### Neutral

- **Ink** (`#3d362e`): all body text, headings, and the snack bar's dark
  counterpart's lighter sibling. The darkest value in the system; never pure
  black.
- **Muted** (`#756b5e`): secondary text, `h2` section labels, field labels,
  placeholders, timestamps, and the "details" link. The workhorse of hierarchy.
- **Border** (`#e5ded2`): every 1px border — cards, inputs, list rows, settings
  dividers. Never a darker gray; it stays warm.
- **Surface** (`#fdfbf7`): card and input fill, primary-button text, avatar
  text. The brightest value; a warm off-white, never pure white.
- **Page** (`#f4f0e8`): the `body` background. The sand the cards sit on.
- **Chip** (`#efe9dd`): inset fields (`.locked-field`), member chips, the
  Wrapped award cards, the privacy panel, and hover backgrounds in the currency
  list. One step deeper than surface, same family.

### Semantic

- **Sage** (`#7a9b6d`): success — positive balances (`.net-pos`), the "assigned"
  badge, the "confirm paid" button text and its hover border, the paid-chip
  on-state, and the snack success dot.
- **Clay** (`#c0534a`): error — negative balances (`.net-neg`), the "no rate"
  and "unassigned" badges, danger buttons, field errors, the snack error dot,
  and the `name-chip-x` hover.

### Chart (Wrapped donut)

Six warm/earthy hues, light-mode contrast checked, in order:
`#b56a4c` (terracotta), `#7a9b6d` (sage), `#c9a227` (ochre), `#6a8fb5` (dusty
blue), `#9b6fa5` (mauve), `#5f9ea0` (teal). These are the only non-neutral
colors outside the semantic pair, and they exist only inside the Wrapped
category chart.

### Named Rules

**The One Accent Rule.** The terracotta accent is the only chromatic color
allowed on a screen outside the semantic pair and the Wrapped chart. If a new
element needs a color to mean "actionable," it gets terracotta — not a second
accent.

**The Tone-Layering Rule.** Depth comes from tone (page → surface → chip) and
1px borders, not from stacked shadows. A screen should never show two
different shadow depths at once.

## Typography

**Display Font:** system stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif`)
**Body Font:** same system stack
**Label/Mono Font:** none — the system stack at small sizes and uppercase tracking serves as the label voice

**Character:** The system stack at 15px is the whole type system. There is no
display font, no webfont, no second family. Hierarchy is carried by weight
(700 h1, 600 h2/labels, 500 buttons/chips), size steps, and the uppercase
muted `h2` — the voice of a field notebook, not a magazine.

### Hierarchy

- **Page title** (700, 24px, -0.02em tracking, 1.45): the trip/journey name at
  the top of every screen; 21px under 480px.
- **Section label** (600, 13px, 0.04em tracking, uppercase, muted): the `h2`
  voice — "Expenses", "Recorded payments", "RECENT ON THIS DEVICE". The only
  uppercase in the system.
- **Body** (400, 15px, 1.45): all prose, list rows, and controls.
- **Field label** (600, 12px, 0.02em tracking, muted): the small label above
  inputs.
- **Meta** (400, 11–13px, muted): timestamps, "+1" overflow counts, the
  "details" link, the pill (🔒/👑).
- **Money** (tabular-nums, 15px 600 for amounts, 24px 700 for the Wrapped
  headline figure): every amount is `font-variant-numeric: tabular-nums` and
  right-aligned in its row.

### Named Rules

**The Uppercase-Only-Here Rule.** Uppercase text is reserved for the `h2`
section label and its settings-modal sibling. No other element goes uppercase;
emphasis comes from weight and color, not case.

## Layout

A single centered column: `#root` is `max-width: 620px`, `margin: 0 auto`,
`padding: 20px 16px 48px`. Under 480px the padding tightens to `12px 10px 40px`
and the card padding to 13px. There is no sidebar, no multi-column grid outside
the owe-card grid (`repeat(auto-fill, minmax(160px, 1fr))`, 140px min under
480px) and the Wrapped facts row (`flex: 1 1 125px`).

The rhythm is 8px-based: 4/8/12/16/20/26px steps. Cards carry 16px padding and
12px bottom margin; list rows carry `11px 2px 6px` padding with a 1px bottom
border; the field block is `8px 0`. The tab bar is a horizontal scroll strip
(`overflow-x: auto`, hidden scrollbar) with 6px gaps, tightening to 4px under
480px.

The owe-card grid is the one place a second column appears, and it collapses
naturally on narrow screens. Everything else stacks.

## Elevation & Depth

Depth is ambient and tonal, never structural. One shadow vocabulary exists:

- **Card shadow** (`0 1px 3px rgba(61,54,46,0.07), 0 4px 14px rgba(61,54,46,0.05)`):
  the only shadow on cards, the snack bar, and elevated content. It is warm
  (built from the ink color, not black) and barely there — a lift off the page,
  not a drop.
- **Modal shadow** (`0 12px 40px rgba(0,0,0,0.18)`): the one deeper shadow,
  reserved for the modal dialog, which floats above a 35%-black scrim.

The Wrapped backdrop is `rgb(61 54 46 / 0.55)` — the ink at 55%, not black.

### Named Rules

**The Flat-By-Default Rule.** Surfaces are flat at rest; the card shadow is the
ambient lift, and no element casts a second shadow. Modals are the only
exception, and they earn their deeper shadow by floating over a scrim.

## Shapes

The form language is one radius scale applied consistently:

- **14px** (`--radius`): cards, modals, the snack bar, the Wrapped privacy
  panel. The signature corner.
- **10px**: every input, select, button, and the currency popover. Controls sit
  one step tighter than their containers.
- **8px**: photo thumbnails, the QR code, and small inset images.
- **999px**: every pill — member chips, badges, tabs, the "confirm paid"
  button, the snack dot, the avatar.

Borders are 1px `--border` everywhere; the only thicker border is the
`.math-total` row's 2px top rule. Avatars are perfect circles (26px default,
44px on owe-cards, 16px in expense rows). The `details.card` summary rotates a
90° chevron; `details.expand` swaps a ▸/▾ glyph.

## Components

### Buttons

- **Shape:** 10px radius, 10px 12px padding (12px 14px under 480px).
- **Primary:** terracotta fill, surface-colored text, 600 weight. Hover darkens
  to `--accent-hover`. Disabled drops to 0.45 opacity.
- **Default:** surface fill, 1px border, ink text, 500 weight. Hover deepens
  the border to `--muted`.
- **Link:** no fill, no border, terracotta text, underline on hover. The
  `danger` variant is clay-red.
- **Focus:** every control shares one ring — `border-color: --accent` plus
  `box-shadow: 0 0 0 3px color-mix(--accent 20%, transparent)`. No outline.

### Chips

- **Member chip:** pill, chip-tone fill, 1px border, 5px 12px 5px 6px padding,
  26px avatar + name + optional 🔒/👑 pill. Hover deepens the border to
  terracotta. The `SelfChip` bolds the name and appends ✓ when linked.
- **Name chip:** pill, surface fill, 13px 600 text; the picked state flips
  border and text to terracotta. The remove `✕` is a borderless muted glyph
  that goes clay-red on hover.
- **Paid chip:** pill, transparent fill, 1px border; the on-state flips border
  and text to sage.

### Cards / Containers

- **Corner Style:** 14px (`--radius`).
- **Background:** surface (`#fdfbf7`) on the page (`#f4f0e8`).
- **Shadow Strategy:** the ambient card shadow only (see Elevation).
- **Border:** 1px `--border`.
- **Internal Padding:** 16px (13px under 480px); `details.card` zeroes its
  padding and lets the summary and `.card-body` (0 16px 14px) own the space.

### Inputs / Fields

- **Style:** surface fill, 1px border, 10px radius, 10px 12px padding, ink
  text. Text inputs hold 16px on coarse pointers to stop iOS auto-zoom.
- **Locked field:** chip-tone fill, muted text — the read-only twin.
- **Focus:** the shared accent ring (see Buttons).
- **Amount field:** 110px wide, right-aligned, tabular-nums.
- **Error:** clay-red 13px text below the field (`.field-error`), or the
  `.badge-unassigned` / `.badge` pill family for row-level states.

### Navigation

- **Tabs:** a horizontal scroll strip of pill buttons. Default: surface fill,
  muted text, 1px border. Active: terracotta fill, surface text. The optional
  `tab-new` badge is a terracotta-tint pill at 0.75em. Under 480px the padding
  grows to 10px 13px and the gap tightens to 4px.
- **PageHead:** a title row with the h1 left and a muted `← back` link right.

### The Owe Card (signature component)

The card that carries a pairwise balance: a 44px avatar (one of nine hashed
earth tones), the member name, the signed amount (sage for "owes you", clay for
"you owe"), an optional payment-method line, and a `✓ confirm paid` pill
(sage text, border deepens to sage on hover) plus a muted underlined "details"
link. It sits in the owe-grid, hover deepens its border to terracotta, and it
is the densest expression of the whole system: avatar, name, money, and action
in one 160px cell.

### The Snack (signature component)

A transient confirmation bar fixed at the bottom center: dark ink fill
(`#2e2a24`), cream text (`#f6f1e8`), 14px 500, an 8px dot that is sage for
success or clay for error, and the card shadow. It rises 14px on entry
(220ms ease-out) and sinks 10px on exit (260ms ease-in), both disabled under
`prefers-reduced-motion`. Tap to dismiss early.

### The Wrapped Card

The recap surface: a card with an uppercase `🎁 TRIP WRAPPED` header, a privacy
panel (chip-tone, 14px radius), an Overview section with a 24px headline
figure, an Awards grid (chip-tone cells, 44px first emoji, terracotta
recipient names), and a Details section with an interactive donut (six chart
hues, a center figure, a legend whose selected row takes the terracotta tint)
and daily-spending bars in terracotta.

## Do's and Don'ts

### Do:

- **Do** use the terracotta accent for every actionable thing — primary
  buttons, links, active tabs, focus rings — and nothing else chromatic.
- **Do** keep amounts `tabular-nums` and right-aligned, with sage/clay
  signaling direction.
- **Do** layer depth by tone (page → surface → chip) and 1px borders; reach for
  the single card shadow, never a second depth.
- **Do** hold the radius scale: 14px containers, 10px controls, 999px pills.
- **Do** keep text inputs at 16px on coarse pointers so iOS never auto-zooms.
- **Do** respect `prefers-reduced-motion`: the snack animations and the pie
  slice transition are the only motion in the system, and both yield.

### Don't:

- **Don't** introduce a second accent color. If it means "actionable," it is
  terracotta.
- **Don't** use pure black or pure white anywhere — the system's darkest and
  brightest values are `#3d362e` and `#fdfbf7`.
- **Don't** add a display font or webfont; the system stack at 15px is the
  whole type system.
- **Don't** uppercase anything except the `h2` section label and its settings
  sibling.
- **Don't** stack shadows or add a second shadow depth; modals are the only
  exception.
- **Don't** let the Wrapped chart hues escape the donut — they are not a
  general palette.
