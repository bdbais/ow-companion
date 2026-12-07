// Port of ui/FilterTaps.kt: one tap toggles an option, two quick taps narrow to it alone,
// double-tapping a lone option clears the filter, and emptying the last one shows everything.

export const DOUBLE_TAP_WINDOW = 300;

export function toggle<T>(current: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next.size === 0 ? new Set(all) : next;
}

export function isolate<T>(before: ReadonlySet<T>, value: T, all: ReadonlySet<T>): Set<T> {
  return before.size === 1 && before.has(value) ? new Set(all) : new Set([value]);
}

export class FilterTaps<T> {
  private lastValue: T | undefined;
  private lastTapAt = 0;
  private beforeBurst: ReadonlySet<T> = new Set();

  constructor(private readonly windowMillis = DOUBLE_TAP_WINDOW) {}

  onTap(value: T, current: ReadonlySet<T>, all: ReadonlySet<T>, now = Date.now()): Set<T> {
    const isSecondTap = value === this.lastValue && now - this.lastTapAt <= this.windowMillis;
    if (!isSecondTap) this.beforeBurst = current;
    this.lastValue = value;
    this.lastTapAt = now;
    return isSecondTap ? isolate(this.beforeBurst, value, all) : toggle(current, value, all);
  }
}
