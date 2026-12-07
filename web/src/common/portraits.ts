// Pictures decoded once each, for screens that draw them on a canvas.
//
// Port of ui/common/Portraits.kt (and the comic strip's Cutouts.kt): the exporters draw every
// picture many times a second for the length of a clip, so each one is decoded once and kept.
// A picture that is missing yields null rather than throwing: a missing portrait should cost
// a blank square, not a failed export.
//
// Also the browser's stand-in for the files Android copies into the app's own storage:
// pictures a reader brings (or the generator returns) are kept in IndexedDB and referenced by
// an `idb:<key>` string, so a saved board or strip still has its pictures after a reload.
import { mediaUrl } from "../data/dataset";

const STORED = "idb:";
const cache = new Map<string, Promise<HTMLImageElement | null>>();
const ready = new Map<string, HTMLImageElement | null>();

function decode(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * A picture by reference: an `idb:` key, a plain URL, or null. Resolves to null when it
 * cannot be read.
 */
export function loadImage(ref: string | null | undefined): Promise<HTMLImageElement | null> {
  if (!ref) return Promise.resolve(null);
  let pending = cache.get(ref);
  if (!pending) {
    pending = (async () => {
      let src = ref;
      if (ref.startsWith(STORED)) {
        const blob = await getStored(ref.slice(STORED.length));
        if (!blob) return null;
        src = URL.createObjectURL(blob);
      }
      return decode(src);
    })().then((img) => {
      ready.set(ref, img);
      return img;
    });
    cache.set(ref, pending);
  }
  return pending;
}

/** The picture if it has already loaded, for synchronous drawing; undefined while pending. */
export function loadedImage(ref: string | null | undefined): HTMLImageElement | null | undefined {
  if (!ref) return null;
  return ready.get(ref);
}

/** Forgets one picture, for when it is replaced or removed. */
export function forgetImage(ref: string): void {
  cache.delete(ref);
  ready.delete(ref);
}

/** A hero as the board and the comic strip need one: key, English name, portrait file. */
export interface RosterHero {
  key: string;
  name: string;
  portrait: string | null;
}

/** The roster from raw wiki.json, sorted by name as both Android view models do. */
export function rosterFrom(wiki: unknown): RosterHero[] {
  const heroes = (wiki as { heroes?: unknown } | null)?.heroes;
  if (!Array.isArray(heroes)) return [];
  return heroes
    .map((h): RosterHero | null => {
      const o = (h ?? {}) as Record<string, unknown>;
      if (typeof o.key !== "string" || typeof o.name !== "string") return null;
      return { key: o.key, name: o.name, portrait: typeof o.portrait === "string" ? o.portrait : null };
    })
    .filter((h): h is RosterHero => h !== null)
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

/** The URL of a hero portrait by the file name the dataset records. */
export function portraitUrl(file: string | null | undefined): string | undefined {
  return mediaUrl(file);
}

/** A hero portrait, decoded once. */
export function portrait(file: string | null | undefined): Promise<HTMLImageElement | null> {
  return loadImage(portraitUrl(file));
}

export function loadedPortrait(file: string | null | undefined): HTMLImageElement | null | undefined {
  return loadedImage(portraitUrl(file));
}

/** Preloads every picture a drawing will need, so the drawing itself can be synchronous. */
export async function preload(refs: (string | null | undefined)[]): Promise<void> {
  await Promise.all(refs.filter(Boolean).map((r) => loadImage(r)));
}

// --- Stored pictures (IndexedDB) -------------------------------------------------------------

const DB = "owc-images";
const STORE = "images";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).finally(() => db.close());
}

async function getStored(key: string): Promise<Blob | null> {
  try {
    return ((await tx("readonly", (s) => s.get(key))) as Blob | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Keeps a picture and returns the reference to put in a saved board or strip, or null when
 * the browser refuses storage (private windows can).
 */
export async function storeImage(prefix: string, blob: Blob): Promise<string | null> {
  const key = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await tx("readwrite", (s) => s.put(blob, key));
    const ref = STORED + key;
    // Ready straight away, without a round trip through the database.
    const img = await decode(URL.createObjectURL(blob));
    cache.set(ref, Promise.resolve(img));
    ready.set(ref, img);
    return ref;
  } catch {
    return null;
  }
}

/** Removes a stored picture. Plain URLs are not ours to delete and are ignored. */
export async function deleteStoredImage(ref: string | null | undefined): Promise<void> {
  if (!ref || !ref.startsWith(STORED)) return;
  forgetImage(ref);
  try {
    await tx("readwrite", (s) => s.delete(ref.slice(STORED.length)));
  } catch {
    // Already gone, or storage refused: nothing to clean up.
  }
}

export function isStoredImage(ref: string | null | undefined): boolean {
  return !!ref && ref.startsWith(STORED);
}
