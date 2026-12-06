import { CfdCalcError, dec, nonNegative, out, positive, roundToStep } from './decimal.ts';
import type { Dec } from './decimal.ts';
import type { Decimalish, InstrumentSpec, ProtectionKind, RoundingMode, Side } from './types.ts';

const MODES: readonly RoundingMode[] = ['nearest', 'down', 'up'];

function mode(value: RoundingMode | undefined): RoundingMode {
  const result = value ?? 'nearest';
  if (!MODES.includes(result)) throw new CfdCalcError(`rounding must be one of ${MODES.join(', ')}`);
  return result;
}

/** +1 when a buy profits from a rising price, -1 for a sell. */
function sideSign(side: Side): 1 | -1 {
  if (side === 'buy') return 1;
  if (side === 'sell') return -1;
  throw new CfdCalcError(`side must be 'buy' or 'sell'`);
}

/** +1 when the protection level sits above the entry price, -1 when below. */
function protectionSign(side: Side, kind: ProtectionKind): 1 | -1 {
  if (kind !== 'stopLoss' && kind !== 'takeProfit') {
    throw new CfdCalcError(`kind must be 'stopLoss' or 'takeProfit'`);
  }
  const sign = sideSign(side);
  return kind === 'takeProfit' ? sign : (-sign as 1 | -1);
}

/** Snaps a price to the instrument's tick grid. */
export function snapToTick(args: { price: Decimalish; tickSize: Decimalish; rounding?: RoundingMode }): string {
  const tick = positive(args.tickSize, 'tickSize');
  return out(roundToStep(dec(args.price, 'price'), tick, mode(args.rounding)));
}

/** Converts a price distance to pips. The sign of the distance is kept. */
export function priceDistanceToPips(args: { distance: Decimalish; instrument: InstrumentSpec }): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  return out(dec(args.distance, 'distance').div(pip));
}

/** Converts pips to a price distance. The sign of the pips is kept. */
export function pipsToPriceDistance(args: { pips: Decimalish; instrument: InstrumentSpec }): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  return out(dec(args.pips, 'pips').times(pip));
}

/** Spread in pips. Negative when the quote is crossed (ask below bid). */
export function spreadInPips(args: { bid: Decimalish; ask: Decimalish; instrument: InstrumentSpec }): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  return out(dec(args.ask, 'ask').minus(dec(args.bid, 'bid')).div(pip));
}

/**
 * Stop-loss or take-profit price that lies `pips` away from the entry price, snapped to the tick grid.
 * A buy's stop loss and a sell's take profit are below the entry; the other two are above.
 */
export function protectionPriceFromPips(args: {
  entryPrice: Decimalish;
  pips: Decimalish;
  side: Side;
  kind: ProtectionKind;
  instrument: InstrumentSpec;
  rounding?: RoundingMode;
}): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  const tick = positive(args.instrument.tickSize, 'instrument.tickSize');
  const distance = dec(args.pips, 'pips').times(pip).times(protectionSign(args.side, args.kind));
  return out(roundToStep(dec(args.entryPrice, 'entryPrice').plus(distance), tick, mode(args.rounding)));
}

/**
 * Distance in pips from the entry price to a stop-loss or take-profit price.
 * Positive when the price is on the correct side of the entry for that protection kind,
 * negative when it is on the wrong side.
 */
export function protectionPipsFromPrice(args: {
  entryPrice: Decimalish;
  price: Decimalish;
  side: Side;
  kind: ProtectionKind;
  instrument: InstrumentSpec;
}): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  const distance = dec(args.price, 'price').minus(dec(args.entryPrice, 'entryPrice'));
  return out(distance.times(protectionSign(args.side, args.kind)).div(pip));
}

function moneyPerPriceUnit(lots: Decimalish, instrument: InstrumentSpec, conversionRate: Decimalish | undefined): Dec {
  const contract = positive(instrument.contractSize, 'instrument.contractSize');
  const rate = positive(conversionRate ?? 1, 'conversionRate');
  return positive(lots, 'lots').times(contract).times(rate);
}

/**
 * Money value of one pip for a position of the given size, in the account currency.
 * `conversionRate` converts the instrument's quote (profit) currency to the account currency; it defaults to 1.
 */
export function pipValue(args: { lots: Decimalish; instrument: InstrumentSpec; conversionRate?: Decimalish }): string {
  const pip = positive(args.instrument.pipSize, 'instrument.pipSize');
  return out(moneyPerPriceUnit(args.lots, args.instrument, args.conversionRate).times(pip));
}

/**
 * Profit or loss if a position opened at `openPrice` closes at `closePrice`:
 * (close - open) x side x lots x contractSize x conversionRate. Not rounded.
 */
export function profitAtPrice(args: {
  openPrice: Decimalish;
  closePrice: Decimalish;
  side: Side;
  lots: Decimalish;
  instrument: InstrumentSpec;
  conversionRate?: Decimalish;
}): string {
  const move = dec(args.closePrice, 'closePrice').minus(dec(args.openPrice, 'openPrice'));
  const perUnit = moneyPerPriceUnit(args.lots, args.instrument, args.conversionRate);
  return out(move.times(sideSign(args.side)).times(perUnit));
}

/**
 * Close price at which a position would show the given profit (negative for a loss).
 * The inverse of `profitAtPrice`, snapped to the instrument's tick grid.
 */
export function priceForProfit(args: {
  openPrice: Decimalish;
  profit: Decimalish;
  side: Side;
  lots: Decimalish;
  instrument: InstrumentSpec;
  conversionRate?: Decimalish;
  rounding?: RoundingMode;
}): string {
  const tick = positive(args.instrument.tickSize, 'instrument.tickSize');
  const perUnit = moneyPerPriceUnit(args.lots, args.instrument, args.conversionRate);
  const move = dec(args.profit, 'profit').div(perUnit).times(sideSign(args.side));
  return out(roundToStep(dec(args.openPrice, 'openPrice').plus(move), tick, mode(args.rounding)));
}

/**
 * The closest a stop-loss or take-profit price may sit to a reference price.
 * The level must be at least `minDistance` away (a price distance, such as a broker's stops level),
 * and never less than one tick. Returns a `max` bound for levels that sit below the reference
 * and a `min` bound for levels that sit above it.
 *
 * Which reference price applies (bid, ask or the order's entry price) is the caller's decision.
 */
export function protectionPriceLimit(args: {
  referencePrice: Decimalish;
  side: Side;
  kind: ProtectionKind;
  instrument: InstrumentSpec;
  minDistance?: Decimalish;
}): { bound: 'min' | 'max'; price: string } {
  const tick = positive(args.instrument.tickSize, 'instrument.tickSize');
  const requested = nonNegative(args.minDistance ?? 0, 'minDistance');
  const distance = requested.gt(tick) ? requested : tick;
  const sign = protectionSign(args.side, args.kind);
  const reference = dec(args.referencePrice, 'referencePrice');
  return sign === 1
    ? { bound: 'min', price: out(roundToStep(reference.plus(distance), tick, 'up')) }
    : { bound: 'max', price: out(roundToStep(reference.minus(distance), tick, 'down')) };
}

/** Whether a stop-loss or take-profit price respects `protectionPriceLimit`. */
export function isProtectionPriceValid(args: {
  price: Decimalish;
  referencePrice: Decimalish;
  side: Side;
  kind: ProtectionKind;
  instrument: InstrumentSpec;
  minDistance?: Decimalish;
}): boolean {
  const limit = protectionPriceLimit(args);
  const price = dec(args.price, 'price');
  return limit.bound === 'min' ? price.gte(limit.price) : price.lte(limit.price);
}
