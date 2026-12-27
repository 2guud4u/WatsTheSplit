# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are friends splitting shared costs on a trip — the open public at
`watsthesplit.jiathe.dev`, not a closed circle. One person (often the trip
organizer) creates a Trip or a Journey and shares a link or QR code; everyone
else joins by opening that link. The owner-operator (you) self-hosts it, but the
product is open to anyone. The core audience is the person on their phone mid-
trip: they need to add an expense, see who owes whom, and settle up with as
little friction as possible.

## Product Purpose

WatsTheSplit splits trip expenses among friends. It exists to make "who owes who"
on a shared trip effortless and fair, especially across currencies: each expense
locks the exchange rate in effect when it was recorded, so the number everyone
sees matches what was actually paid. Success is a group finishing a trip with
balances that are trustworthy and settled, without any member hitting a wall —
the join has to be as easy as possible.

## Positioning

Link-first, no sign-in wall. Anyone with a Trip Link (or QR code) can open the
trip, create expenses, and pick who they are, all without an account; email-code
sign-in (a 4-letter code, no password, no OAuth) is optional and only locks a
name to an account. The mechanism a neighboring product could not truthfully
copy: the per-expense locked exchange rate (rate + provider timestamp stored at
creation, re-fetched only if the currency changes), which keeps multi-currency
balances honest. Journeys add a shared "who owes who" view across a group of
trips that share one settlement currency.

## Operating Context

- A trip runs on a phone, usually while out and about — the design is phone-first.
- Joining is by opening a shareable link or scanning a QR code; the trip password
  rides in the URL fragment (`#/t/<token>?pw=…`) so the link unlocks the trip.
- Members are added as names (placeholders) and claimed later; a claimed member
  is device-only, a linked member is tied to a signed-in email account.
- Expenses are one payer, participants, and a total; shares can be equal, fixed,
  or itemized. Balances are pairwise nets in the settlement currency.
- After a trip (or journey) ends, Wrapped shows a spending recap with awards;
  Payment Nudges are kind reminder emails to signed-in people who still owe.
- Self-hosted: a single Bun + TypeScript process with a SQLite file, deployed as
  Docker behind a Cloudflare Tunnel on an owned domain. Backing up is copying one
  SQLite file. Live updates go out over Server-Sent Events.

## Capabilities and Constraints

Confirmed functionality: Trips (name, date range, trip currency, settlement
currency, required password), Members (placeholder / claimed / linked), Expenses
(payer, participants, total; equal / fixed / itemized shares), locked exchange
rates per expense, pairwise Balances in the settlement currency, Settlements,
Journeys (group of trips sharing one "who owes who" view and settlement
currency), Journey Links granting read access, Payment Methods and Payment
Nudges, History (every change, live), and Wrapped recaps with awards.

Durable constraints:

- **No sign-in wall.** Do not "fix" access by requiring sign-in; that undoes the
  main product decision. Email-code sign-in stays optional.
- **Phone-first, ease of use.** The primary surface is a phone mid-trip; optimize
  for one-handed, low-friction use before anything else.
- **Locked rate honesty.** Every expense stores its rate and the provider's
  timestamp; never present a "live" rate as if it were the recorded one.
- **Wire contract is snake_case end to end**; error codes are typed against
  `ErrorCode`. Vocabulary follows `GLOSSARY.md` (Trip, Member, Expense, Share,
  Balance, Settlement, Payer, Change, Payment Method, …); no new domain term
  without a glossary entry.
- **Self-hosted single process.** Availability depends on the home server and the
  tunnel; scaling past one process would need a pub/sub layer.
- **Exchange-rate provider is the free tier** (daily, or hourly with a key);
  creating an expense never fails because of rates. Commercial-use terms are
  unverified — revisit if the app is ever offered commercially.

Explicitly undecided: whether a specific aesthetic direction should replace the
incumbent muted earth/sand look is open (the user is open to a redesign). Nothing
about voice, brand assets, or a logo has been confirmed as binding yet.

## Evidence on Hand

- Live public deployment: `https://watsthesplit.jiathe.dev`.
- Seeded demo trip (THB, settles in USD): `#/t/demo?pw=demo`, locally or on the
  public URL.
- Real data: a populated `data.db`; the smoke test spawns a server on :3999 with
  seeded FX rates and runs the full API flow.
- Design rationale lives in `docs/adr/` (six ADRs: journey-owned nudge setting,
  locked hourly rate, link-first access, self-hosted SQLite + tunnel, journey
  link read access, journey balances, member re-select). Vocabulary in
  `GLOSSARY.md`. Standards checklist in `docs/standards-checklist.md`.
- No testimonials, press, case studies, or brand assets exist. Do not fabricate
  any.

## Product Principles

1. **Frictionless join.** Opening a link is the whole onboarding; never put a
   wall between a friend and the trip.
2. **Phone-first.** Design for the one hand, mid-trip, on a phone screen before
   desktop.
3. **Honest money.** Locked rates, visible rate age, and balances that match what
   was actually paid — trust is the product.
4. **One vocabulary.** Code and copy align with `GLOSSARY.md`; a term means one
   thing.
5. **Self-hosted reality.** Respect the single-process, single-file deployment
   constraints; no feature that silently assumes a managed cloud.

## Accessibility & Inclusion

Target WCAG 2.2 AA. The app is phone-first and used in varied real-world
conditions (bright sun, one hand, motion), so legibility, tap-target size, and
reduced-motion support are product requirements, not polish.
