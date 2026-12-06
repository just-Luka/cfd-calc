import { CfdCalcError, dec, maxDec, nonNegative, out, positive } from './decimal.ts';
import type { Dec } from './decimal.ts';
import type { CommissionRule, Decimalish, InstrumentSpec, Side, SwapSpec, Weekday } from './types.ts';

const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const BUSINESS_DAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];

function weekday(value: unknown, name: string): Weekday {
  if (typeof value !== 'string' || !WEEKDAYS.includes(value as Weekday)) {
    throw new CfdCalcError(`${name} must be one of ${WEEKDAYS.join(', ')}`);
  }
  return value as Weekday;
}

/**
 * Number of nights of swap applied at the rollover that ends the given weekday:
 * 0 on days the instrument does not charge, 3 on the triple-swap day, otherwise 1.
 * `chargedWeekdays` defaults to Monday to Friday. Pass `tripleSwapWeekday: null` for instruments charged every day.
 */
export function swapNights(args: {
  weekday: Weekday;
  tripleSwapWeekday: Weekday | null;
  chargedWeekdays?: readonly Weekday[];
}): number {
  const day = weekday(args.weekday, 'weekday');
  const triple = args.tripleSwapWeekday === null ? null : weekday(args.tripleSwapWeekday, 'tripleSwapWeekday');
  const charged = args.chargedWeekdays ?? BUSINESS_DAYS;
  if (!Array.isArray(charged)) throw new CfdCalcError('chargedWeekdays must be a list of weekdays');
  charged.forEach((value, index) => weekday(value, `chargedWeekdays[${index}]`));
  if (!charged.includes(day)) return 0;
  return day === triple ? 3 : 1;
}

/**
 * Overnight financing for a position. Positive results are credited, negative results are charged.
 * - points:  rate x pointSize x contractSize x lots x nights x conversionRate
 * - percent: lots x contractSize x price x (rate / 100) / daysInYear x nights x conversionRate
 */
export function swap(args: {
  lots: Decimalish;
  side: Side;
  instrument: InstrumentSpec;
  swap: SwapSpec;
  /** Required for percentage swaps. */
  price?: Decimalish;
  /** Nights charged; 1 when omitted. See `swapNights`. */
  nights?: Decimalish;
  conversionRate?: Decimalish;
}): string {
  if (args.side !== 'buy' && args.side !== 'sell') throw new CfdCalcError(`side must be 'buy' or 'sell'`);
  const spec = args.swap;
  if (!spec || (spec.type !== 'points' && spec.type !== 'percent')) {
    throw new CfdCalcError(`swap.type must be 'points' or 'percent'`);
  }
  const rate = dec(args.side === 'buy' ? spec.long : spec.short, args.side === 'buy' ? 'swap.long' : 'swap.short');
  const size = nonNegative(args.lots, 'lots').times(positive(args.instrument.contractSize, 'instrument.contractSize'));
  const scale = nonNegative(args.nights ?? 1, 'nights').times(positive(args.conversionRate ?? 1, 'conversionRate'));

  let perNight: Dec;
  if (spec.type === 'points') {
    perNight = rate.times(positive(spec.pointSize, 'swap.pointSize')).times(size);
  } else {
    if (args.price === undefined) throw new CfdCalcError('price is required for a percentage swap');
    const days = positive(spec.daysInYear ?? 360, 'swap.daysInYear');
    perNight = size.times(positive(args.price, 'price')).times(rate).div(100).div(days);
  }
  return out(perNight.times(scale));
}

/**
 * Commission for a trade, as a positive cost in the account currency.
 * `sides` is 1 for one fill (the default) or 2 for a round trip. A rule's `minimum` applies per side.
 */
export function commission(args: {
  lots: Decimalish;
  instrument: InstrumentSpec;
  rule: CommissionRule;
  /** Required for `percent` and `perMillion` rules. */
  price?: Decimalish;
  conversionRate?: Decimalish;
  sides?: 1 | 2;
}): string {
  const rule = args.rule;
  const lots = nonNegative(args.lots, 'lots');
  const sides = args.sides ?? 1;
  if (sides !== 1 && sides !== 2) throw new CfdCalcError('sides must be 1 or 2');
  if (!rule) throw new CfdCalcError('rule is required');
  const value = nonNegative(rule.value, 'rule.value');

  let perSide: Dec;
  if (rule.type === 'perLot') {
    perSide = value.times(lots);
  } else if (rule.type === 'perUnit') {
    perSide = value.times(lots).times(positive(args.instrument.contractSize, 'instrument.contractSize'));
  } else if (rule.type === 'fixed') {
    perSide = value;
  } else if (rule.type === 'percent' || rule.type === 'perMillion') {
    if (args.price === undefined) throw new CfdCalcError(`price is required for a ${rule.type} commission`);
    const notional = lots
      .times(positive(args.instrument.contractSize, 'instrument.contractSize'))
      .times(positive(args.price, 'price'))
      .times(positive(args.conversionRate ?? 1, 'conversionRate'));
    perSide = notional.times(value).div(rule.type === 'percent' ? 100 : 1_000_000);
  } else {
    throw new CfdCalcError(`rule.type must be 'perLot', 'perUnit', 'perMillion', 'percent' or 'fixed'`);
  }
  if (rule.minimum !== undefined) perSide = maxDec(perSide, nonNegative(rule.minimum, 'rule.minimum'));
  return out(perSide.times(sides));
}
