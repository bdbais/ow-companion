// JUnit's assertEquals(expected, actual, delta), which vitest has no direct equivalent for
// (toBeCloseTo takes decimal digits, not an absolute tolerance).
export function assertNear(expected: number, actual: number, delta: number, message = ""): void {
  const ok = expected === actual || Math.abs(expected - actual) <= delta;
  if (!ok) {
    throw new Error(`${message ? message + ": " : ""}expected ${expected} but was ${actual} (delta ${delta})`);
  }
}
