export { CfdCalcError } from './decimal.ts';
export { commission, swap, swapNights } from './costs.ts';
export {
  freeMargin,
  hedgedLots,
  hedgedLotsForOrder,
  marginLevel,
  marginRequired,
  marginStatus,
  maxAffordableLots,
  notionalValue,
  tieredMargin,
} from './margin.ts';
export {
  isProtectionPriceValid,
  pipValue,
  pipsToPriceDistance,
  priceDistanceToPips,
  priceForProfit,
  profitAtPrice,
  protectionPipsFromPrice,
  protectionPriceFromPips,
  protectionPriceLimit,
  snapToTick,
  spreadInPips,
} from './price.ts';
export { marketStatus } from './sessions.ts';
export { checkLots, snapLots } from './volume.ts';
export type { LotCheck } from './volume.ts';
export type {
  CommissionRule,
  Decimalish,
  HedgePolicy,
  InstrumentSpec,
  MarginTier,
  ProtectionKind,
  RoundingMode,
  Side,
  SwapSpec,
  TradingSession,
  WeekTime,
  Weekday,
} from './types.ts';
