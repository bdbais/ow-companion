// Port of ui/FilterTaps.kt.
//
// The tap rule shared by the chip rows: one tap adds or removes, a quick second tap on the
// same chip narrows to that one alone (or clears it, if it already was alone). Emptying the
// selection folds back to everything, because "show nothing" is never what a tap means.

export const FilterSelection = {
  /** One tap: plain add or remove, with empty folded back to everything. */
  toggle<T>(current: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
    const next = new Set(current);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next.size === 0 ? new Set(all) : next;
  },

  /** Two taps: narrow to this one, or clear if it was already the only one. */
  isolate<T>(before: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
    return before.size === 1 && before.has(value) ? new Set(all) : new Set([value]);
  },
};

/** Android's own double-tap timeout, so it matches the rest of the system. */
export const DOUBLE_TAP_WINDOW = 300;

/**
 * Turns a stream of taps on one chip row into the selection those taps mean.
 *
 * The single-tap effect is applied immediately rather than waiting to see whether a second
 * tap is coming; the double-tap result replaces the selection outright.
 */
export class FilterTaps<T> {
  private lastValue: T | undefined = undefined;
  private lastTapAt = 0;
  private beforeBurst: ReadonlySet<T> = new Set();
  private hasTapped = false;

  constructor(private readonly windowMillis: number = DOUBLE_TAP_WINDOW) {}

  onTap(value: T, current: ReadonlySet<T>, all: ReadonlySet<T>, now: number = Date.now()): Set<T> {
    const isSecondTap = this.hasTapped && value === this.lastValue && now - this.lastTapAt <= this.windowMillis;
    if (!isSecondTap) this.beforeBurst = current;
    this.lastValue = value;
    this.lastTapAt = now;
    this.hasTapped = true;
    return isSecondTap
      ? FilterSelection.isolate(this.beforeBurst, value, all)
      : FilterSelection.toggle(current, value, all);
  }
}
