# Contributing

Thanks for helping. This library is small on purpose; these rules keep it trustworthy.

## Ground rules

- **Formulas come from public sources.** Cite the platform documentation or textbook definition in the pull request. Do not contribute code, constants or test data taken from a broker's private systems.
- **Broker policy is an input.** Anything that differs between brokers (hedging rule, tier boundaries, day-count basis, triple-swap day, stop-out level) is an argument, never a built-in constant.
- **Exact decimals.** Use the helpers in `src/decimal.ts`; do not do arithmetic on JavaScript numbers.
- **One argument object per function,** using the field names already in use (`lots`, `price`, `instrument`, `conversionRate`, `side`).
- **Invalid input throws `CfdCalcError`.**

## Test vectors

Every exported function needs a file in `vectors/` named after it; the test suite fails if one is missing.

- Each case has a `name`, named `args`, and either an `expected` value or `"throws": true`.
- Work out `expected` by hand from the formula, or take it from a real platform and say which one in the pull request. Never paste the library's own output as the expected value.
- Cover both sides, a currency conversion, an edge of each range and at least one rejected input.

## Workflow

```sh
npm install
npm test
npm run typecheck
npm run build
```

Add a line to `CHANGELOG.md` under "Unreleased" for any change a user would notice.

## Reporting a wrong result

Open an issue with the inputs, the result you got, the result you expected and where the expected value comes from (platform, account type, date). A failing vector is the most useful form.
