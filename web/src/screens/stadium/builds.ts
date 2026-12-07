// Port of data/BuildRepository.kt.
//
// Saved builds as one JSON document - in localStorage here, a file on Android. A handful of
// builds per hero is not a database's worth of data. Storage failing (private windows,
// blocked site data) leaves the list empty rather than breaking the screen.

/** A build somebody put together and named, so they can come back to it. */
export interface SavedBuild {
  id: string;
  name: string;
  hero: string;
  weapon: string;
  /** Item names, in the order they were added. */
  items: string[];
  savedAt: number;
}

export const BUILDS_KEY = "owc.stadium.builds";

export interface BuildStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStore(): BuildStore | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function parse(text: string | null): SavedBuild[] {
  if (!text) return [];
  try {
    const raw = JSON.parse(text) as { builds?: unknown };
    if (!Array.isArray(raw.builds)) return [];
    return raw.builds.flatMap((b): SavedBuild[] => {
      if (!b || typeof b !== "object") return [];
      const o = b as Record<string, unknown>;
      if (typeof o.id !== "string" || typeof o.name !== "string" || typeof o.hero !== "string") return [];
      return [
        {
          id: o.id,
          name: o.name,
          hero: o.hero,
          weapon: typeof o.weapon === "string" ? o.weapon : "",
          items: Array.isArray(o.items) ? o.items.filter((i): i is string => typeof i === "string") : [],
          savedAt: typeof o.savedAt === "number" ? o.savedAt : 0,
        },
      ];
    });
  } catch {
    return [];
  }
}

export function newBuildId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  }
}

export class BuildRepository {
  constructor(private readonly store: BuildStore | null = defaultStore()) {}

  all(): SavedBuild[] {
    try {
      return parse(this.store?.getItem(BUILDS_KEY) ?? null);
    } catch {
      return [];
    }
  }

  save(build: SavedBuild): SavedBuild[] {
    return this.mutate((builds) => {
      const existing = builds.findIndex((b) => b.id === build.id);
      if (existing < 0) return [...builds, build];
      const next = [...builds];
      next[existing] = build;
      return next;
    });
  }

  delete(id: string): SavedBuild[] {
    return this.mutate((builds) => builds.filter((b) => b.id !== id));
  }

  rename(id: string, name: string): SavedBuild[] {
    return this.mutate((builds) => builds.map((b) => (b.id === id ? { ...b, name } : b)));
  }

  /** A copy under a new id, so editing the clone never touches the original. */
  clone(id: string, now: number = Date.now()): SavedBuild[] {
    return this.mutate((builds) => {
      const source = builds.find((b) => b.id === id);
      if (!source) return builds;
      return [...builds, { ...source, id: newBuildId(), name: `${source.name} (copy)`, savedAt: now }];
    });
  }

  private mutate(transform: (builds: SavedBuild[]) => SavedBuild[]): SavedBuild[] {
    const updated = transform(this.all());
    try {
      this.store?.setItem(BUILDS_KEY, JSON.stringify({ builds: updated }, null, 2));
    } catch {
      // Not remembered beyond this visit; the list on screen is still right.
    }
    return updated;
  }
}
