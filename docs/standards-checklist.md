# Spec: Make the Codebase Readable & Conform to Best Practices

**Destination:** a checklist, in order of execution, for the whole codebase (server + client + shared), conforming to current best practices for a Bun + TypeScript + React + Vite stack.
**Source decisions:** map [issue #1](https://github.com/2guud4u/WatsTheSplit/issues/1) — research #2, tooling #3, tsconfig #8, rules #4, conventions #5, splitting #7.

## Scope

- **In:** server (Bun + TS, no framework), client (React 19 + Vite 6), shared (wire types). One standard, all three.
- **Out:** test strategy, feature work, performance, behavior changes.

## Execution order (checklist)

### 1. Splitting (before tooling)

Each file >300 lines becomes a reviewable unit; then tooling + bulk fix run on reasonable units.

**server/app.ts (1157) → per-domain routes + slim app** (the routes are already grouped by domain with comment markers):
- `server/routes/auth.ts` — config, me, auth (email/verify/signout), my-trips
- `server/routes/trips.ts` — trip CRUD, history, password, settings, delete, detail-view
- `server/routes/members.ts` — claim, add, patch, delete
- `server/routes/expenses.ts` — expense CRUD + paid, participants, shares, split
- `server/routes/items.ts` — item CRUD
- `server/routes/photos.ts` — photo CRUD
- `server/routes/settlements.ts` — settlement CRUD
- `server/routes/journeys.ts` — journeys + accessible-trips + member-suggestions
- `server/app.ts` (slim) — harness: AppDeps, deps, statements, handle, route registration (imports each domain's `Route[]`)

**client/pages/TripView.tsx (655) → extract inline components:**
- `client/components/ClaimCard.tsx` (line 80)
- `client/components/SettlementCard.tsx` (line 29, the inline `Owe` wrapper — one OweCard + confirm/details modal)
- `client/components/Settings.tsx` (line 554, incl. SettingsDates)
- `client/pages/TripView.tsx` stays the page

**Medium files (300-line cap applied to all):**
- `server/wrapped.ts` (558) → `server/wrapped/stats.ts` (stats collection + types) + `server/wrapped/awards.ts` (award menu)
- `client/pages/JourneyView.tsx` (519) → `client/components/DetailModal.tsx`, `client/components/MarkPaidModal.tsx`, `client/components/JourneySettings.tsx`
- `server/db.ts` (322) → `server/db/migrate.ts` (schema + migrations) + `server/db.ts` (db, stmt, openDb)
- `client/services/api.ts` (304) → `client/services/transport.ts` (route table + transport) + `client/services/api.ts` (core, createApi)

### 2. Introduce tooling (Biome)

- Add `@biomejs/biome` 2.6.4 (linter + formatter, one tool).
- Config: `biome.json` — preset `recommended` (correctness, suspicious, style, performance; a11y + nursery off), plus `noFloatingPromises`, `noExplicitAny`, `react-hooks`. All rules **error** severity.

### 3. TypeScript tsconfig flags (slice 1: safe + hygiene)

- Add: `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, `verbatimModuleSyntax`, `isolatedModules`.
- Fix any new errors (small blast radius). Verify `verbatimModuleSyntax` against `allowImportingTsExtensions` (drop the Bun idiom if they conflict).

### 4. TypeScript tsconfig flags (slice 2: noUncheckedIndexedAccess)

- Add `noUncheckedIndexedAccess`. Fix with intent (not `!`) — this is the large blast radius, so its own slice.

### 5. Bulk lint fix (one reviewable patch)

- Run Biome; fix everything it flags in one branch (one reviewable patch).

### 6. Enforce (CI gate + pre-commit)

- `husky` (9.x) + `lint-staged` (15.x) pre-commit (lint + format + type check on staged files).
- GitHub Actions workflow: `biome check` + `tsc --noEmit` + `build` on every PR (the repo has no `.github` yet).
- Turn the gate on clean — the bulk fix is already in, so it passes from day one.

### 7. Codify conventions (codify-don't-churn)

- File naming: camelCase files + components PascalCase (as-is, no change).
- Structure: one file = one concern, soft 300-line cap (a signal to split, not a hard rule).
- Error handling: adopt the existing pattern explicitly as the single standard — every handler is try/catch + `abort(err(code, msg))`, response shape `{ error: { code, msg } }`, codes snake_case; client checks `res.error`.
- Comments: comment why-not-what; JSDoc for exported API; line comments for non-obvious logic.
- Domain terms: code names align with GLOSSARY.md (Trip, Member, Expense, Balance, Settlement, Payer, Share, Change, Payment Method); no new terms without a glossary entry.

## Final tool config

```jsonc
// biome.json
{
  "formatter": { "enabled": true, "indentStyle": "tab" },
  "linter": {
    "enabled": true,
    "preset": "recommended",
    "rules": {
      "recommended": true,
      "suspicious": { "noExplicitAny": true },
      "nursery": { "noFloatingPromises": true },
      "react-hooks": { "rules-of-hooks": true, "exhaustive-deps": true }
    }
  }
}
```

```jsonc
// tsconfig.json — add to existing (which already has strict: true)
{
  "compilerOptions": {
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noImplicitOverride": true,
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "noUncheckedIndexedAccess": true
  }
}
```

## Verification

- `tsc --noEmit` passes (all flags).
- `biome check` passes (all rules, all errors).
- The CI workflow (biome + tsc + build) is green on every PR.
- Pre-commit hook (lint + format + type check) runs on staged files.
- Every file over the 300-line cap is split per the plan.

## Further notes

- The `exactOptionalPropertyTypes`, `noUnusedLocals`, `noUnusedParameters` flags stay OFF (some libraries don't cope; Biome reports unused code as warnings).
- `noFloatingPromises` and `noExplicitAny` are typed rules — Biome's type-aware check must be enabled (the spec's config above notes it).
- The 300-line cap is soft; the splitting plan is the spec's deliverable, not a hard rule.
- Conventions are codify-don't-churn — the spec writes them down, no existing code changes for them (the splitting is the only structural change).
