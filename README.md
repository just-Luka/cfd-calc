# cfd-calc

[![npm](https://img.shields.io/npm/v/cfd-calc)](https://www.npmjs.com/package/cfd-calc)
[![CI](https://github.com/just-Luka/cfd-calc/actions/workflows/ci.yml/badge.svg)](https://github.com/just-Luka/cfd-calc/actions/workflows/ci.yml)
[![License](https://img.shields.io/npm/l/cfd-calc)](LICENSE)

Pre-trade maths for CFD and FX platforms, driven by the instrument specification.

Every trading front end has to answer the same questions before an order is sent: how far away is this stop in pips, what is that worth in money, which price gives me a 100 USD loss, is this price on the tick grid. `cfd-calc` answers them as pure functions with exact decimal arithmetic.

**Status: 0.1, early.** The results are indicative estimates. The figures a broker's trading server reports are the authoritative ones.

![One order ticket, every number from cfd-calc](order-ticket.jpg)

## Installation

```sh
npm install cfd-calc
```

Requires Node 22.18 or later.

## Example

```ts
import { priceForProfit, protectionPriceFromPips, profitAtPrice } from 'cfd-calc';

const eurusd = { pipSize: '0.0001', tickSize: '0.00001', contractSize: '100000' };

protectionPriceFromPips({ entryPrice: '1.1', pips: '20', side: 'buy', kind: 'stopLoss', instrument: eurusd });
// '1.098'

profitAtPrice({ openPrice: '1.1', closePrice: '1.1025', side: 'buy', lots: '0.5', instrument: eurusd });
// '125'

priceForProfit({ openPrice: '1.1', profit: '-100', side: 'sell', lots: '1', instrument: eurusd });
// '1.101'
```

## Functions

**Prices and pips**

| Function | Answers |
|---|---|
| `snapToTick` | Which valid price is nearest to (or just below / above) this one? |
| `priceDistanceToPips`, `pipsToPriceDistance` | How many pips is this price distance, and back? |
| `spreadInPips` | How wide is this quote? |
| `protectionPriceFromPips` | Where is a stop loss or take profit that is N pips from entry? |
| `protectionPipsFromPrice` | How many pips from entry is this stop loss or take profit? |
| `pipValue` | What is one pip worth for this position size? |
| `profitAtPrice` | What is the profit or loss if the position closes at this price? |
| `priceForProfit` | Which close price gives this profit or loss? |
| `protectionPriceLimit`, `isProtectionPriceValid` | How close to the market may a stop loss or take profit sit? |

**Order size**

| Function | Answers |
|---|---|
| `checkLots` | Is this size within the minimum, maximum and step, and if not, why? |
| `snapLots` | What is the nearest allowed size? |

**Margin**

| Function | Answers |
|---|---|
| `notionalValue` | What is the exposure of this position? |
| `marginRequired` | What margin does it need at a single rate? |
| `tieredMargin` | What margin does it need under a tiered schedule, on top of an existing position? |
| `hedgedLots`, `hedgedLotsForOrder` | How many lots attract margin when long and short positions offset? |
| `maxAffordableLots` | What is the largest size the free margin covers? |
| `freeMargin`, `marginLevel`, `marginStatus` | Where does the account stand against margin call and stop out? |

**Costs**

| Function | Answers |
|---|---|
| `swap` | What is the overnight financing, by points or by annual percentage? |
| `swapNights` | How many nights are charged at this rollover (triple-swap day, weekends)? |
| `commission` | What does the trade cost per lot, per unit, per million, as a percentage or as a fixed fee? |

**Trading hours**

| Function | Answers |
|---|---|
| `marketStatus` | Is the market open at this instant, when does that next change, and when does it next open? |

## Design

- **The instrument spec is an input.** Pip size, tick size and contract size differ between brokers for the same symbol, so nothing is inferred from a symbol name or a digit count.
- **Exact decimals.** Inputs are strings or numbers; results are decimal strings in plain notation. Arithmetic uses [big.js](https://github.com/MikeMcl/big.js), so `0.1 + 0.2` problems do not appear.
- **One argument object per function,** with the same field names everywhere.
- **Divisions carry 40 decimal places.** `marginLevel` (2 decimals) and `effectiveMarginRate` (10 decimals) are the only results rounded further.
- **No rounding unless stated.** Only the functions that return a price to place an order at (`snapToTick`, `protectionPriceFromPips`, `priceForProfit`, `protectionPriceLimit`) round, and only to the tick grid. Rounding money to an account currency's decimals is left to the caller.
- **Currency conversion is a rate you pass in.** `conversionRate` converts the instrument's quote currency to the account currency and defaults to 1.
- **Invalid input throws `CfdCalcError`,** for example a zero tick size or an unknown side.

## Formulas

- pips = price distance / pipSize
- pip value = pipSize × contractSize × lots × conversionRate
- profit = (closePrice − openPrice) × direction × lots × contractSize × conversionRate, where direction is +1 for a buy and −1 for a sell
- A buy's stop loss and a sell's take profit sit below the reference price; a buy's take profit and a sell's stop loss sit above it.
- notional value = lots × contractSize × price × conversionRate
- margin = notional value × marginRate
- tiered margin = the sum, over the bands the order occupies, of (lots in the band × that band's rate) × contractSize × price × conversionRate
- margin-bearing lots when hedged = |long − short| + 2 × hedgedFactor × min(long, short)
- margin level = equity / used margin × 100
- swap by points = rate × pointSize × contractSize × lots × nights × conversionRate
- swap by percentage = lots × contractSize × price × (rate / 100) / daysInYear × nights × conversionRate

The profit formula suits instruments whose profit is linear in price (spot FX and most CFDs). Futures-style instruments priced by tick value are not covered yet.

## Broker policy is an input

Brokers differ in how they margin hedged positions, where tier boundaries sit, which day carries triple swap, the day-count basis for percentage swaps, and the margin-call and stop-out levels. None of these are built in. Each is an argument, so the library describes the calculation and the caller supplies the policy.

Two defaults exist for convenience and can be overridden: percentage swaps use a 360-day year, and swap is charged Monday to Friday.

## Test vectors

The `vectors/` folder holds every test case as JSON: a function name, named arguments and the expected result. The TypeScript tests run them, and an implementation in another language can prove it gives the same results by running the same files.

```json
{ "name": "buy stop loss is below entry",
  "args": { "entryPrice": "1.1", "pips": "20", "side": "buy", "kind": "stopLoss",
            "instrument": { "pipSize": "0.0001", "tickSize": "0.00001", "contractSize": "100000" } },
  "expected": "1.098" }
```

The expected values were worked out by hand from the formulas above. They have not yet been compared with the output of a trading server.

## Development

```sh
npm install
npm test          # runs the vectors
npm run typecheck
npm run build     # emits dist/
```

## Not included yet

- Hedging offsets inside `maxAffordableLots`.
- Margin tiers defined by notional value instead of lots.
- Netting-mode position accounting.
- Trailing and guaranteed stops.
- Futures-style profit by tick value.
- Holiday calendars and time-zone conversion for trading sessions; sessions are weekly and in UTC.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Licence

Apache-2.0
