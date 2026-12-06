import { CfdCalcError } from './decimal.ts';
import type { TradingSession, WeekTime, Weekday } from './types.ts';

const DAY_INDEX: Record<Weekday, number> = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;
const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** Milliseconds from Monday 00:00 UTC. */
function weekPosition(point: WeekTime, name: string): number {
  const day = point && Object.hasOwn(DAY_INDEX, point.day) ? DAY_INDEX[point.day] : undefined;
  if (day === undefined) throw new CfdCalcError(`${name}.day must be a weekday such as 'mon'`);
  const match = typeof point.time === 'string' ? TIME.exec(point.time) : null;
  if (!match) throw new CfdCalcError(`${name}.time must be HH:mm or HH:mm:ss`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  const endOfDay = hours === 24 && minutes === 0 && seconds === 0;
  if (!endOfDay && (hours > 23 || minutes > 59 || seconds > 59)) {
    throw new CfdCalcError(`${name}.time is not a valid time of day: ${point.time}`);
  }
  return day * DAY_MS + (hours * 3600 + minutes * 60 + seconds) * 1000;
}

type Interval = [start: number, end: number];

/** Sorted, non-touching open intervals within one week. */
function openIntervals(sessions: readonly TradingSession[]): Interval[] {
  if (!Array.isArray(sessions)) throw new CfdCalcError('sessions must be a list');
  const pieces: Interval[] = [];
  sessions.forEach((session, index) => {
    const start = weekPosition(session?.open, `sessions[${index}].open`) % WEEK_MS;
    const rawEnd = weekPosition(session?.close, `sessions[${index}].close`);
    if (rawEnd % WEEK_MS === start) {
      throw new CfdCalcError(`sessions[${index}] opens and closes at the same moment`);
    }
    const end = rawEnd % WEEK_MS === 0 ? WEEK_MS : rawEnd;
    if (end > start) pieces.push([start, end]);
    else pieces.push([start, WEEK_MS], [0, end]);
  });
  pieces.sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const piece of pieces) {
    const last = merged[merged.length - 1];
    if (last && piece[0] <= last[1]) last[1] = Math.max(last[1], piece[1]);
    else merged.push([piece[0], piece[1]]);
  }
  return merged;
}

/**
 * Whether the market is open at an instant, and when that next changes.
 * `at` is an ISO 8601 instant with a time zone, e.g. "2026-12-07T10:30:00Z".
 * - `nextChange`: the close time while open, or the next open time while closed.
 * - `nextOpen`: the next time the market opens after `at`, whether or not it is open now.
 * Both are ISO 8601 UTC strings, and both are null when the market never changes state
 * (no sessions, or open all week). A session's close time is exclusive.
 * Holidays and daylight-saving shifts are the caller's concern: pass the sessions that apply to the week in question.
 */
export function marketStatus(args: { sessions: readonly TradingSession[]; at: string }): {
  isOpen: boolean;
  nextChange: string | null;
  nextOpen: string | null;
} {
  const intervals = openIntervals(args.sessions);
  if (typeof args.at !== 'string' || !INSTANT.test(args.at)) {
    throw new CfdCalcError('at must be an ISO 8601 instant with a time zone');
  }
  const atMs = Date.parse(args.at);
  if (Number.isNaN(atMs)) throw new CfdCalcError(`at is not a valid instant: ${args.at}`);

  const first = intervals[0];
  const last = intervals[intervals.length - 1];
  if (!first || !last) return { isOpen: false, nextChange: null, nextOpen: null };
  if (intervals.length === 1 && first[0] === 0 && first[1] === WEEK_MS) {
    return { isOpen: true, nextChange: null, nextOpen: null };
  }

  // A session running to the end of the week continues into one starting at Monday 00:00,
  // so join them into a single run whose end lies in the following week.
  const runs: Interval[] = intervals.map(([start, end]) => [start, end]);
  if (runs.length > 1 && first[0] === 0 && last[1] === WEEK_MS) {
    runs.pop();
    runs.shift();
    runs.push([last[0], WEEK_MS + first[1]]);
  }

  // 1970-01-01 was a Thursday, three days after a Monday.
  const position = (((atMs + 3 * DAY_MS) % WEEK_MS) + WEEK_MS) % WEEK_MS;
  const instant = (weekMs: number) => new Date(atMs + (weekMs - position)).toISOString();

  let closesAt: number | undefined;
  for (const [start, end] of runs) {
    if (start <= position && position < end) closesAt = end;
    else if (start <= position + WEEK_MS && position + WEEK_MS < end) closesAt = end - WEEK_MS;
  }
  const laterStart = runs.find(([start]) => start > position);
  const opensAt = laterStart ? laterStart[0] : (runs[0] as Interval)[0] + WEEK_MS;

  const nextOpen = instant(opensAt);
  return closesAt === undefined
    ? { isOpen: false, nextChange: nextOpen, nextOpen }
    : { isOpen: true, nextChange: instant(closesAt), nextOpen };
}
