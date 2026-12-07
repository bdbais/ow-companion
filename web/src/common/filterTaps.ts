// Port of ui/FilterTaps.kt: one tap toggles an option, two quick taps narrow to it alone,
// double-tapping a lone option clears the filter, and emptying the last one shows everything.
// The second tap is judged against the selection as it stood before the first tap of the pair.

/** Android's own double-tap timeout, so it matches the rest of the system. */
export const DOUBLE_TAP_WINDOW = 300;

/** One tap: plain add or remove, with empty folded back to everything. */
export function toggle<T>(current: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size === 0 ? new Set(all) : next;
}

/** Two taps: narrow to this one, or clear if it was already the only one. */
export function isolate<T>(before: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
  return before.size === 1 && before.has(value) ? new Set(all) : new Set([value]);
}

/**
 * Turns a stream of taps on one chip row into the selection those taps mean. The single-tap
 * effect is applied immediately; a double tap replaces the selection outright.
 */
export class FilterTaps<T> {
  private lastValue: T | undefined = undefined;
  private hasLast = false;
  private lastTapAt = 0;
  private beforeBurst: ReadonlySet<T> = new Set();

  constructor(private readonly windowMillis: number = DOUBLE_TAP_WINDOW) {}

  onTap(value: T, current: ReadonlySet<T>, all: ReadonlySet<T>, now: number = Date.now()): Set<T> {
    const isSecondTap = this.hasLast && value === this.lastValue && now - this.lastTapAt <= this.windowMillis;
    if (!isSecondTap) this.beforeBurst = new Set(current);
    this.lastValue = value;
    this.hasLast = true;
    this.lastTapAt = now;
    return isSecondTap ? isolate(this.beforeBurst, value, all) : toggle(current, value, all);
  }
}
