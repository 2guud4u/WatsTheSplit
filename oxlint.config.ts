import cloudflare from "@cloudflare/oxlint-config"
import { defineConfig } from "oxlint"

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: cloudflare.ignorePatterns,
  // Temporarily off to land the preset as a passing baseline; each is
  // re-enabled (with fixes) or justified in its own commit.
  rules: {
    "@nkzw/no-instanceof": "off",
    eqeqeq: "off",
    "no-console": "off",
    "no-empty": "off",
    "no-promise-executor-return": "off",
    "no-unused-expressions": "off",
    "no-unused-vars": "off",
    "no-useless-assignment": "off",
    "object-shorthand": "off",
    "import/consistent-type-specifier-style": "off",
    "import/no-namespace": "off",
    "quality/no-array-filter-map": "off",
    "quality/no-conditional-empty-object-spread": "off",
    "quality/no-known-value-widening": "off",
    "quality/no-object-parameters": "off",
    "quality/no-unknown-returns": "off",
    "quality/no-unsafe-dictionary-type": "off",
    "react/button-has-type": "off",
    "react/immutability": "off",
    "react/no-unescaped-entities": "off",
    "react/refs": "off",
    "react/set-state-in-effect": "off",
    // the preset wants Array<T>; this codebase writes T[] everywhere (208 sites) and
    // nothing but style depends on it, so converting is pure churn
    "typescript/array-type": "off",
    "typescript/no-empty-object-type": "off",
    "typescript/no-misused-spread": "off",
    "typescript/no-non-null-assertion": "off",
    "typescript/no-unnecessary-type-assertion": "off",
    "typescript/no-unsafe-argument": "off",
    "typescript/no-unsafe-assignment": "off",
    "typescript/no-unsafe-call": "off",
    "typescript/no-unsafe-member-access": "off",
    "typescript/no-unsafe-return": "off",
    "typescript/no-unsafe-type-assertion": "off",
    "typescript/switch-exhaustiveness-check": "off",
    "typescript/use-unknown-in-catch-callback-variable": "off",
    "unicorn/catch-error-name": "off",
    "unicorn/consistent-function-scoping": "off",
    "unicorn/no-useless-spread": "off",
    "unicorn/numeric-separators-style": "off",
    "unicorn/prefer-array-some": "off",
    "unicorn/prefer-at": "off",
    "unicorn/prefer-number-properties": "off",
    "unicorn/prefer-set-has": "off",
    "unicorn/prefer-string-replace-all": "off",
    "unicorn/prefer-top-level-await": "off",
  },
  overrides: [
    {
      // async event handlers are the house pattern and React ignores what a
      // handler returns; non-attribute callbacks stay checked
      files: ["**/*.tsx"],
      rules: { "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }] },
    },
  ],
})
