// The ring logic of ui/common/Vault.kt, kept apart from the drawing so it can be tested.
import { lazy, maskedList, maskedText } from "./masked";
import { SeededRandom } from "./seeded";

/** The two words on it, packed for the same reason as the panels'. */
export const face = lazy(() => maskedList("FfV5jXbUG+Z3"));

/**
 * How far apart the three arms sit, in notches. Nine letters and arms three notches apart
 * means every position is a clean reading.
 */
export const ARMS = [0, 3, 6];

/** Which arm is the pale one. */
export const PALE_ARM = 1;

/** Read off the arms in order: warm, pale, warm. Masked, like everything else that opens. */
export const answer = lazy(() => Array.from(maskedText("A+dm")));

/** How many letters go round. */
export const RING = 9;

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** What the three arms read at a given notch. */
export function reading(letters: string[], notch: number): string[] {
  return ARMS.map((offset) => letters[mod(notch + offset, letters.length)]);
}

export function opens(letters: string[], notch: number): boolean {
  return reading(letters, notch).join("") === answer().join("");
}

export function step(notch: number, by: number, size: number): number {
  return mod(notch + by, size);
}

/**
 * The ring: shuffled every time, and always solvable exactly once. The answer is planted
 * three notches apart at a random offset and the rest filled around it.
 */
export function vaultLetters(seed: number | bigint): string[] {
  const random = new SeededRandom(seed);
  const ring: (string | null)[] = new Array(RING).fill(null);
  const offset = random.nextIntUntil(RING);
  const wanted = answer();
  wanted.forEach((letter, index) => {
    ring[mod(offset + ARMS[index], RING)] = letter;
  });
  const filler = random.shuffle(
    Array.from({ length: 26 }, (_, i) => String.fromCharCode(65 + i)).filter((c) => !wanted.includes(c)),
  );
  let next = 0;
  for (let i = 0; i < ring.length; i++) if (ring[i] === null) ring[i] = filler[next++];
  return ring as string[];
}
