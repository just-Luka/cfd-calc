import BigJs from 'big.js';
import type { Decimalish, RoundingMode } from './types.ts';

// An isolated constructor, so this library never changes big.js settings for the host application.
const Big = BigJs();
Big.DP = 40;

export type Dec = InstanceType<typeof Big>;

export class CfdCalcError extends RangeError {
  override name = 'CfdCalcError';
}

export function dec(value: Decimalish, name: string): Dec {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new CfdCalcError(`${name} must be a finite number, got ${value}`);
  }
  try {
    return new Big(value);
  } catch {
    throw new CfdCalcError(`${name} is not a valid decimal: ${JSON.stringify(value)}`);
  }
}

export function positive(value: Decimalish, name: string): Dec {
  const result = dec(value, name);
  if (result.lte(0)) throw new CfdCalcError(`${name} must be greater than zero, got ${result.toFixed()}`);
  return result;
}

export function nonNegative(value: Decimalish, name: string): Dec {
  const result = dec(value, name);
  if (result.lt(0)) throw new CfdCalcError(`${name} must not be negative, got ${result.toFixed()}`);
  return result;
}

/** Rounds to a whole number of steps and returns the stepped value. */
export function roundToStep(value: Dec, step: Dec, mode: RoundingMode): Dec {
  const steps = value.div(step);
  let whole: Dec;
  if (mode === 'nearest') {
    whole = steps.round(0, Big.roundHalfUp);
  } else {
    whole = steps.round(0, Big.roundDown); // truncates toward zero
    if (mode === 'down' && steps.lt(whole)) whole = whole.minus(1);
    if (mode === 'up' && steps.gt(whole)) whole = whole.plus(1);
  }
  return whole.times(step);
}

/** Plain decimal notation, never exponent form, with no trailing zeros. */
export function out(value: Dec): string {
  return value.toFixed();
}

/** Rounds half away from zero to a number of decimal places. */
export function roundDp(value: Dec, decimals: number): Dec {
  return value.round(decimals, Big.roundHalfUp);
}

export function minDec(a: Dec, b: Dec): Dec {
  return a.lt(b) ? a : b;
}

export function maxDec(a: Dec, b: Dec): Dec {
  return a.gt(b) ? a : b;
}
