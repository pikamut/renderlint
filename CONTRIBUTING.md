# Contributing

## Setup

```bash
npm ci
npx playwright install chromium
npm run typecheck
npm test
```

`npm test` builds the TypeScript sources, then runs unit tests and Playwright fixture audits in headless Chromium.

## Add a rule

1. Add the rule id to `RULE_IDS` in `src/types.ts` and a row in `src/rules.ts`.
2. Collect any extra DOM data in `src/collect.ts` if the existing snapshot is not enough.
3. Emit findings from `src/audit.ts` with a stable selector, measured value, threshold, and CSS fix.
4. Add a failing fixture under `test/fixtures/` and an assertion in `test/integration/fixtures.test.ts`.
5. Keep `test/fixtures/clean-page.html` at zero findings.

Rules must stay deterministic: DOM geometry, computed style, hit-testing, and pixel math only.
