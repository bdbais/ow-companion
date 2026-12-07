// Port of ui/common/Masked.kt.
//
// Short strings the source does not spell out. Obfuscation, not protection: the key is a few
// lines down. What it buys is that a plain search of the code or the bundle finds nothing.
//
// Values are UTF-8, masked against a repeating key, then Base64. Lists join their parts with
// the unit separator, which no value here can contain.

const KEY = [0x5a, 0xa5, 0x3c, 0xc3, 0x69, 0x96];
const SEPARATOR = "\u001F";

export function maskedText(packed: string): string {
  const raw = atob(packed);
  const plain = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) plain[i] = raw.charCodeAt(i) ^ KEY[i % KEY.length];
  return new TextDecoder("utf-8").decode(plain);
}

export function maskedList(packed: string): string[] {
  return maskedText(packed).split(SEPARATOR);
}

/** The same transform the other way, for the shared key used by the packed artwork. */
export function unmaskBytes(masked: Uint8Array): Uint8Array {
  const out = new Uint8Array(masked.length);
  for (let i = 0; i < masked.length; i++) out[i] = masked[i] ^ KEY[i % KEY.length];
  return out;
}

/** Evaluated once, on first use, like Kotlin's `by lazy`. */
export function lazy<T>(make: () => T): () => T {
  let done = false;
  let value: T;
  return () => {
    if (!done) {
      value = make();
      done = true;
    }
    return value;
  };
}
