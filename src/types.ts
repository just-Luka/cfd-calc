/** A decimal value. Pass strings for exactness; numbers are read via their shortest decimal form. */
export type Decimalish = string | number;

export type Side = 'buy' | 'sell';

export type ProtectionKind = 'stopLoss' | 'takeProfit';

/** `nearest` rounds halves away from zero; `down` and `up` are floor and ceiling. */
export type RoundingMode = 'nearest' | 'down' | 'up';

/**
 * The part of an instrument specification that pre-trade maths needs.
 * Every value comes from the broker's symbol specification; nothing is assumed.
 */
export interface InstrumentSpec {
  /** Display name only; never used in a calculation. */
  symbol?: string;
  /** Price movement that counts as one pip, e.g. 0.0001 for EURUSD, 0.01 for USDJPY, 1 for many indices. */
  pipSize: Decimalish;
  /** Smallest price increment the instrument can be quoted or ordered at. */
  tickSize: Decimalish;
  /** Units of the underlying per 1 lot, e.g. 100000 for a standard FX lot. */
  contractSize: Decimalish;
}

/**
 * One band of a tiered (dynamic) margin schedule. Bands are marginal, like tax brackets:
 * only the part of the position inside a band is margined at that band's rate.
 */
export interface MarginTier {
  /** Upper edge of the band in lots of total position size; `null` for an open-ended last band. */
  upToLots: Decimalish | null;
  /** Margin as a fraction of notional value, e.g. 0.02 for 2% (1:50 leverage). */
  marginRate: Decimalish;
}

/**
 * How opposite positions in the same instrument are margined.
 * - `net`: only the unhedged difference is margined.
 * - `largerLeg`: the larger of the two sides is margined.
 * - `sum`: both sides are margined in full.
 * - `{ hedgedFactor }`: each hedged lot is margined at this fraction (0 = net, 0.5 = largerLeg, 1 = sum).
 */
export type HedgePolicy = 'net' | 'largerLeg' | 'sum' | { hedgedFactor: Decimalish };

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** Overnight financing terms. Positive rates are credited to the client, negative rates are charged. */
export type SwapSpec =
  | { type: 'points'; long: Decimalish; short: Decimalish; /** Price value of one point. */ pointSize: Decimalish }
  | {
      type: 'percent';
      /** Annual rate in percent, e.g. -3.6 for a 3.6% yearly charge. */
      long: Decimalish;
      short: Decimalish;
      /** Day-count basis; 360 when omitted. */
      daysInYear?: Decimalish;
    };

/** A commission rule. Money values are in the account currency and apply per side. */
export interface CommissionRule {
  /**
   * - `perLot`: `value` per lot traded.
   * - `perUnit`: `value` per unit of the underlying (lots x contractSize), e.g. cents per share.
   * - `perMillion`: `value` per 1,000,000 of notional value.
   * - `percent`: `value` percent of notional value.
   * - `fixed`: `value` per trade.
   */
  type: 'perLot' | 'perUnit' | 'perMillion' | 'percent' | 'fixed';
  value: Decimalish;
  /** Smallest commission charged per side. */
  minimum?: Decimalish;
}

/** A point in the trading week, in UTC. `time` is `HH:mm` or `HH:mm:ss`; `24:00` means the end of the day. */
export interface WeekTime {
  day: Weekday;
  time: string;
}

/** A weekly recurring trading session in UTC. A session may run across midnight or across the end of the week. */
export interface TradingSession {
  open: WeekTime;
  close: WeekTime;
}
