import { dec, maxDec, minDec, out, positive, roundToStep } from './decimal.ts';
import type { Dec } from './decimal.ts';
import { CfdCalcError } from './decimal.ts';
import type { Decimalish, RoundingMode } from './types.ts';

interface LotLimits {
  minLots: Decimalish;
  maxLots: Decimalish;
  lotStep: Decimalish;
}

function limits(args: LotLimits): { min: Dec; max: Dec; step: Dec } {
  const step = positive(args.lotStep, 'lotStep');
  const min = positive(args.minLots, 'minLots');
  const max = positive(args.maxLots, 'maxLots');
  if (max.lt(min)) throw new CfdCalcError('maxLots must not be smaller than minLots');
  return { min, max, step };
}

export type LotCheck = { valid: true } | { valid: false; reason: 'belowMin' | 'aboveMax' | 'offStep' };

/** Checks an order size against the instrument's minimum, maximum and step. Sizes must be multiples of the step. */
export function checkLots(args: { lots: Decimalish } & LotLimits): LotCheck {
  const { min, max, step } = limits(args);
  const lots = dec(args.lots, 'lots');
  if (lots.lt(min)) return { valid: false, reason: 'belowMin' };
  if (lots.gt(max)) return { valid: false, reason: 'aboveMax' };
  if (!roundToStep(lots, step, 'down').eq(lots)) return { valid: false, reason: 'offStep' };
  return { valid: true };
}

/** Moves an order size onto the step grid (rounding down unless told otherwise) and into the allowed range. */
export function snapLots(args: { lots: Decimalish; rounding?: RoundingMode } & LotLimits): string {
  const { min, max, step } = limits(args);
  const rounding = args.rounding ?? 'down';
  if (rounding !== 'down' && rounding !== 'up' && rounding !== 'nearest') {
    throw new CfdCalcError('rounding must be one of nearest, down, up');
  }
  const snapped = roundToStep(dec(args.lots, 'lots'), step, rounding);
  return out(minDec(maxDec(snapped, min), max));
}
