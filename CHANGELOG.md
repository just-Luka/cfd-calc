# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/). Until 1.0, minor versions may change the API.

## Unreleased

### Added

- Prices and pips: `snapToTick`, `priceDistanceToPips`, `pipsToPriceDistance`, `spreadInPips`,
  `protectionPriceFromPips`, `protectionPipsFromPrice`, `pipValue`, `profitAtPrice`, `priceForProfit`,
  `protectionPriceLimit`, `isProtectionPriceValid`.
- Order size: `checkLots`, `snapLots`.
- Margin: `notionalValue`, `marginRequired`, `tieredMargin`, `hedgedLots`, `hedgedLotsForOrder`,
  `maxAffordableLots`, `freeMargin`, `marginLevel`, `marginStatus`.
- Costs: `swap`, `swapNights`, `commission`.
- Trading hours: `marketStatus`.
- Language-neutral JSON test vectors for every function in `vectors/`.
