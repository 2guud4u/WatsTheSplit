import cloudflare from "@cloudflare/oxlint-config"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  // Temporarily off to land the preset as a passing baseline; each is
  // re-enabled (with fixes) or justified in its own commit.
  rules: {
    // `x instanceof Response` is the one guard the access layer (resolveTrip, resolveJourney)
    // and the Abort/ApiError seams use to tell a result from an early reply; replacing it
    // means re-modelling those unions, not tidying 38 call sites
    "@nkzw/no-instanceof": "off",
    // the suggested .values().filter().map() needs the ES2025 iterator-helpers lib, and the
    // client ships to browsers without guaranteed support; the arrays here are tiny
    "quality/no-array-filter-map": "off",
    // the Record<string, …> lookup tables (CATEGORIES, CC, CURRENCY_COUNTRIES, ZERO/THREE) are
    // indexed by runtime strings; literal key types would make every lookup a type error
    "quality/no-known-value-widening": "off",
    // Promise<unknown>/() => unknown on callbacks and handler maps mean "result ignored", and
    // Promise<Ok> is not assignable to Promise<void>, so narrowing them forces wrapper awaits
    "quality/no-unknown-returns": "off",
    // Record<string, unknown> is the wire boundary: request Body, ApiError.data and parsed JSON
    // replies, narrowed at each use
    "quality/no-unsafe-dictionary-type": "off",
    // fetch-on-mount (void load()) is the data pattern in every hook; flagging it means adopting a
    // query library, not fixing a bug. The two derived-state cases (MoneyField, the payment
    // prompt) would be worth fixing separately
    "react/set-state-in-effect": "off",
    // the preset wants Array<T>; this codebase writes T[] everywhere (208 sites) and
    // nothing but style depends on it, so converting is pure churn
    "typescript/array-type": "off",
    // each ! sits right after the lookup or guard that makes it safe (a route re-fetching a row
    // its resolver just proved exists, getElementById("root")); a must() helper would only rename it
    "typescript/no-non-null-assertion": "off",
    // the casts are the typed-API plumbing in client/services/core.ts, DOM event targets, and
    // lazy db proxies: narrowing facts the compiler cannot see, each at a single boundary
    "typescript/no-unsafe-type-assertion": "off",
  },
  overrides: [
    {
      // logging is how the server, the dev script and the tests report; the client has none
      files: ["server/**", "scripts/**", "test/**"],
      rules: { "no-console": "off" },
    },
    {
      // test/ doesn't use the *.test.ts naming the preset keys its test-file
      // exemptions on; these files read untyped JSON replies by design
      files: ["test/**"],
      rules: {
        "typescript/no-unsafe-argument": "off",
        "typescript/no-unsafe-assignment": "off",
        "typescript/no-unsafe-call": "off",
        "typescript/no-unsafe-member-access": "off",
      },
    },
    {
      // async event handlers are the house pattern and React ignores what a
      // handler returns; non-attribute callbacks stay checked
      files: ["**/*.tsx"],
      rules: { "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }] },
    },
  ],
})
