import { CfdCalcError, dec, maxDec, minDec, nonNegative, out, positive, roundDp } from './decimal.ts';
import type { Dec } from './decimal.ts';
import type { Decimalish, HedgePolicy, InstrumentSpec, MarginTier, Side } from './types.ts';

interface Priced {
  price: Decimalish;
  instrument: InstrumentSpec;
  /** Converts the instrument's quote currency to the account currency; 1 when omitted. */
  conversionRate?: Decimalish;
}

/** Account-currency value of one lot at the given price. */
function valuePerLot(args: Priced): Dec {
  return positive(args.price, 'price')
    .times(positive(args.instrument.contractSize, 'instrument.contractSize'))
    .times(positive(args.conversionRate ?? 1, 'conversionRate'));
}

/** Notional value (exposure) of a position: lots x contractSize x price x conversionRate. */
export function notionalValue(args: { lots: Decimalish } & Priced): string {
  return out(nonNegative(args.lots, 'lots').times(valuePerLot(args)));
}

/** Margin for a position at a single margin rate: notional value x marginRate. */
export function marginRequired(args: { lots: Decimalish; marginRate: Decimalish } & Priced): string {
  const rate = positive(args.marginRate, 'marginRate');
  return out(nonNegative(args.lots, 'lots').times(valuePerLot(args)).times(rate));
}

interface Band {
  upTo: Dec | null;
  rate: Dec;
}

function bands(tiers: readonly MarginTier[]): Band[] {
  if (!Array.isArray(tiers) || tiers.length === 0) throw new CfdCalcError('tiers must not be empty');
  let previous: Dec | null = null;
  return tiers.map((tier, index) => {
    const rate = positive(tier.marginRate, `tiers[${index}].marginRate`);
    if (tier.upToLots === null || tier.upToLots === undefined) {
      if (index !== tiers.length - 1) throw new CfdCalcError('only the last tier may be open-ended');
      return { upTo: null, rate };
    }
    const upTo = positive(tier.upToLots, `tiers[${index}].upToLots`);
    if (previous && upTo.lte(previous)) throw new CfdCalcError('tiers must be in ascending order of upToLots');
    previous = upTo;
    return { upTo, rate };
  });
}

/** Largest position the schedule covers, or null when the last band is open-ended. */
function scheduleLimit(schedule: Band[]): Dec | null {
  return schedule[schedule.length - 1]?.upTo ?? null;
}

/** Sum over bands of (lots inside the band x band rate), for a total position of `lots`. */
function rateWeightedLots(lots: Dec, schedule: Band[]): Dec {
  const limit = scheduleLimit(schedule);
  if (limit && lots.gt(limit)) {
    throw new CfdCalcError(`position of ${out(lots)} lots exceeds the last tier (${out(limit)} lots)`);
  }
  let total = dec(0, 'zero');
  let floor = dec(0, 'zero');
  for (const band of schedule) {
    if (lots.lte(floor)) break;
    const ceiling = band.upTo ? minDec(band.upTo, lots) : lots;
    total = total.plus(ceiling.minus(floor).times(band.rate));
    floor = ceiling;
  }
  return total;
}

/**
 * Margin for an order under a tiered margin schedule.
 * `existingLots` is the position already held in the instrument; the order is margined
 * in the bands it occupies on top of that position.
 * `effectiveMarginRate` is the blended rate for this order, rounded to 10 decimal places.
 */
export function tieredMargin(
  args: { lots: Decimalish; tiers: readonly MarginTier[]; existingLots?: Decimalish } & Priced,
): { margin: string; effectiveMarginRate: string } {
  const schedule = bands(args.tiers);
  const lots = positive(args.lots, 'lots');
  const existing = nonNegative(args.existingLots ?? 0, 'existingLots');
  const weighted = rateWeightedLots(existing.plus(lots), schedule).minus(rateWeightedLots(existing, schedule));
  return {
    margin: out(weighted.times(valuePerLot(args))),
    effectiveMarginRate: out(roundDp(weighted.div(lots), 10)),
  };
}

function hedgedFactor(policy: HedgePolicy): Dec {
  if (policy === 'net') return dec(0, 'policy');
  if (policy === 'largerLeg') return dec('0.5', 'policy');
  if (policy === 'sum') return dec(1, 'policy');
  if (policy && typeof policy === 'object' && 'hedgedFactor' in policy) {
    const factor = nonNegative(policy.hedgedFactor, 'policy.hedgedFactor');
    if (factor.gt(1)) throw new CfdCalcError('policy.hedgedFactor must be between 0 and 1');
    return factor;
  }
  throw new CfdCalcError(`policy must be 'net', 'largerLeg', 'sum' or { hedgedFactor }`);
}

function marginBearing(long: Dec, short: Dec, factor: Dec): Dec {
  const hedged = minDec(long, short);
  const unhedged = maxDec(long, short).minus(hedged);
  return unhedged.plus(hedged.times(2).times(factor));
}

/**
 * Lots that attract margin when long and short positions are held in the same instrument:
 * the unhedged difference in full, plus each hedged lot at the policy's fraction.
 */
export function hedgedLots(args: { longLots: Decimalish; shortLots: Decimalish; policy: HedgePolicy }): string {
  const factor = hedgedFactor(args.policy);
  return out(marginBearing(nonNegative(args.longLots, 'longLots'), nonNegative(args.shortLots, 'shortLots'), factor));
}

/**
 * Change in margin-bearing lots if a new order is added to existing long and short positions.
 * Negative when the order reduces margin by hedging an existing position.
 */
export function hedgedLotsForOrder(args: {
  longLots: Decimalish;
  shortLots: Decimalish;
  side: Side;
  lots: Decimalish;
  policy: HedgePolicy;
}): string {
  const factor = hedgedFactor(args.policy);
  const long = nonNegative(args.longLots, 'longLots');
  const short = nonNegative(args.shortLots, 'shortLots');
  const lots = positive(args.lots, 'lots');
  if (args.side !== 'buy' && args.side !== 'sell') throw new CfdCalcError(`side must be 'buy' or 'sell'`);
  const after =
    args.side === 'buy' ? marginBearing(long.plus(lots), short, factor) : marginBearing(long, short.plus(lots), factor);
  return out(after.minus(marginBearing(long, short, factor)));
}

/**
 * Largest order size, on the lot-step grid, whose margin fits within the free margin.
 * Pass either a single `marginRate` or a tiered schedule in `tiers` (with `existingLots` if a position is held).
 * Returns "0" when even the minimum size is not affordable. Hedging offsets are not considered.
 */
export function maxAffordableLots(
  args: {
    freeMargin: Decimalish;
    minLots: Decimalish;
    maxLots: Decimalish;
    lotStep: Decimalish;
    marginRate?: Decimalish;
    tiers?: readonly MarginTier[];
    existingLots?: Decimalish;
  } & Priced,
): string {
  const free = dec(args.freeMargin, 'freeMargin');
  const step = positive(args.lotStep, 'lotStep');
  const min = positive(args.minLots, 'minLots');
  let max = positive(args.maxLots, 'maxLots');
  if (max.lt(min)) throw new CfdCalcError('maxLots must not be smaller than minLots');
  if ((args.marginRate === undefined) === (args.tiers === undefined)) {
    throw new CfdCalcError('pass exactly one of marginRate or tiers');
  }
  const perLot = valuePerLot(args);
  const existing = nonNegative(args.existingLots ?? 0, 'existingLots');

  let marginFor: (lots: Dec) => Dec;
  if (args.tiers !== undefined) {
    const schedule = bands(args.tiers);
    const limit = scheduleLimit(schedule);
    if (limit) max = minDec(max, limit.minus(existing));
    const base = rateWeightedLots(limit ? minDec(existing, limit) : existing, schedule);
    marginFor = (lots) => rateWeightedLots(existing.plus(lots), schedule).minus(base).times(perLot);
  } else {
    const rate = positive(args.marginRate as Decimalish, 'marginRate');
    marginFor = (lots) => lots.times(perLot).times(rate);
  }

  // Margin never falls as size grows, so search the step grid for the last affordable size.
  let low = 0;
  let high = max.lte(0) ? 0 : Number(max.div(step).round(0, 0).toFixed());
  if (!Number.isSafeInteger(high)) throw new CfdCalcError('maxLots / lotStep is too large');
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (marginFor(step.times(middle)).lte(free)) low = middle;
    else high = middle - 1;
  }
  const result = step.times(low);
  return result.lt(min) ? '0' : out(result);
}

/** Free margin: equity minus used margin. Negative when the account is over-margined. */
export function freeMargin(args: { equity: Decimalish; usedMargin: Decimalish }): string {
  return out(dec(args.equity, 'equity').minus(nonNegative(args.usedMargin, 'usedMargin')));
}

/**
 * Margin level in percent: equity / used margin x 100, rounded to 2 decimal places.
 * Returns null when no margin is in use.
 */
export function marginLevel(args: { equity: Decimalish; usedMargin: Decimalish }): string | null {
  const used = nonNegative(args.usedMargin, 'usedMargin');
  if (used.eq(0)) return null;
  return out(roundDp(dec(args.equity, 'equity').div(used).times(100), 2));
}

/**
 * Classifies a margin level against the broker's margin-call and stop-out levels (all in percent).
 * A level at or below a threshold triggers it. A null level (no margin in use) is `ok`.
 */
export function marginStatus(args: {
  marginLevel: Decimalish | null;
  marginCallLevel: Decimalish;
  stopOutLevel: Decimalish;
}): 'ok' | 'marginCall' | 'stopOut' {
  const call = nonNegative(args.marginCallLevel, 'marginCallLevel');
  const stopOut = nonNegative(args.stopOutLevel, 'stopOutLevel');
  if (stopOut.gt(call)) throw new CfdCalcError('stopOutLevel must not be above marginCallLevel');
  if (args.marginLevel === null) return 'ok';
  const level = dec(args.marginLevel, 'marginLevel');
  if (level.lte(stopOut)) return 'stopOut';
  if (level.lte(call)) return 'marginCall';
  return 'ok';
}
