// The comic strip's data and every change to it, as pure functions.
// Port of ui/comics/ComicModels.kt and the state logic of ComicViewModel.kt.
import type { RosterHero } from "../../common/portraits";

/** The shape of a balloon: says, thinks, shouts, or the narrator's caption. */
export type Balloon = "Speech" | "Thought" | "Shout" | "Caption";
export const BALLOONS: Balloon[] = ["Speech", "Thought", "Shout", "Caption"];

export const BALLOON_LABEL: Record<Balloon, string> = {
  Speech: "comics_balloon_speech",
  Thought: "comics_balloon_thought",
  Shout: "comics_balloon_shout",
  Caption: "comics_balloon_caption",
};

/** One line of dialogue. `x`/`y` are fractions of the panel; the tail aims itself. */
export interface Line {
  id: string;
  text: string;
  kind: Balloon;
  x: number;
  y: number;
}

/**
 * A hero (round portrait token) or a generated figure (a whole cut-out standing on its
 * feet) in a panel. Exactly one of `portrait` and `figure` is set.
 */
export interface Actor {
  id: string;
  heroKey: string;
  heroName: string;
  portrait: string | null;
  /** Stored cut-out picture, for figures that are not heroes. */
  figure: string | null;
  x: number;
  y: number;
  scale: number;
  flipped: boolean;
}

export interface Panel {
  id: string;
  background: string | null;
  actors: Actor[];
  lines: Line[];
}

export interface Strip {
  name: string;
  panels: Panel[];
}

export interface ComicState {
  strip: Strip;
  panelIndex: number;
  /** Which balloon the text field is editing. */
  editing: string | null;
  /** Which character is selected, so scale and flip know what they act on. */
  picked: string | null;
}

export const emptyStrip = (): Strip => ({ name: "", panels: [{ id: "1", background: null, actors: [], lines: [] }] });

export const initialComicState = (): ComicState => ({ strip: emptyStrip(), panelIndex: 0, editing: null, picked: null });

let counter = 0;
function nano(): string {
  counter = (counter + 1) % 1000;
  return `${Date.now()}${String(counter).padStart(3, "0")}`;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function panelAt(strip: Strip, index: number): Panel {
  return strip.panels[index] ?? strip.panels[0];
}
export const currentPanel = (s: ComicState) => panelAt(s.strip, s.panelIndex);
export const currentLine = (s: ComicState) => currentPanel(s).lines.find((l) => l.id === s.editing) ?? null;

function updatePanel(s: ComicState, change: (p: Panel) => Panel): ComicState {
  return { ...s, strip: { ...s.strip, panels: s.strip.panels.map((p, i) => (i === s.panelIndex ? change(p) : p)) } };
}

export const setName = (s: ComicState, name: string): ComicState => ({ ...s, strip: { ...s.strip, name } });

export const selectPanel = (s: ComicState, index: number): ComicState => ({ ...s, panelIndex: index, editing: null, picked: null });

/** A new panel starts empty: the next panel is usually a different shot. */
export function addPanel(s: ComicState): ComicState {
  const panels = [...s.strip.panels, { id: `p${s.strip.panels.length + 1}-${nano()}`, background: null, actors: [], lines: [] }];
  return { ...s, strip: { ...s.strip, panels }, panelIndex: panels.length - 1, editing: null, picked: null };
}

export function removePanel(s: ComicState): ComicState {
  if (s.strip.panels.length <= 1) return s;
  const panels = s.strip.panels.filter((_, i) => i !== s.panelIndex);
  return { ...s, strip: { ...s.strip, panels }, panelIndex: Math.min(s.panelIndex, panels.length - 1), editing: null, picked: null };
}

/** Left, then right, then centre-ish; the one on the right looks left. */
export function addActor(s: ComicState, hero: RosterHero): ComicState {
  return updatePanel(s, (p) => {
    const slots: [number, number][] = [[0.28, 0.55], [0.72, 0.55], [0.5, 0.72]];
    const [x, y] = slots[p.actors.length] ?? [0.5, 0.5];
    return {
      ...p,
      actors: [
        ...p.actors,
        { id: `a${nano()}`, heroKey: hero.key, heroName: hero.name, portrait: hero.portrait, figure: null, x, y, scale: 1, flipped: p.actors.length === 1 },
      ],
    };
  });
}

/** A chosen figure, standing where a figure usually stands. */
export function addFigure(s: ComicState, figure: string): ComicState {
  return updatePanel(s, (p) => {
    const slots: [number, number][] = [[0.28, 0.78], [0.72, 0.78], [0.5, 0.82]];
    const [x, y] = slots[p.actors.length] ?? [0.5, 0.8];
    return {
      ...p,
      actors: [...p.actors, { id: `a${nano()}`, heroKey: "", heroName: "", portrait: null, figure, x, y, scale: 1, flipped: p.actors.length === 1 }],
    };
  });
}

export const moveActor = (s: ComicState, id: string, x: number, y: number) =>
  updatePanel(s, (p) => ({ ...p, actors: p.actors.map((a) => (a.id === id ? { ...a, x: clamp(x, 0, 1), y: clamp(y, 0, 1) } : a)) }));

export const scaleActor = (s: ComicState, id: string, by: number) =>
  updatePanel(s, (p) => ({ ...p, actors: p.actors.map((a) => (a.id === id ? { ...a, scale: clamp(a.scale * by, 0.4, 2.2) } : a)) }));

export const flipActor = (s: ComicState, id: string) =>
  updatePanel(s, (p) => ({ ...p, actors: p.actors.map((a) => (a.id === id ? { ...a, flipped: !a.flipped } : a)) }));

export function removeActor(s: ComicState, id: string): ComicState {
  const next = updatePanel(s, (p) => ({ ...p, actors: p.actors.filter((a) => a.id !== id) }));
  return next.picked === id ? { ...next, picked: null } : next;
}

export function addLine(s: ComicState, kind: Balloon): ComicState {
  const id = `l${nano()}`;
  const next = updatePanel(s, (p) => ({
    ...p,
    lines: [...p.lines, { id, text: "", kind, x: 0.5, y: Math.min(0.15 + p.lines.length * 0.13, 0.8) }],
  }));
  return { ...next, editing: id, picked: null };
}

export const setLineText = (s: ComicState, id: string, text: string) =>
  updatePanel(s, (p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, text } : l)) }));

export const setLineKind = (s: ComicState, id: string, kind: Balloon) =>
  updatePanel(s, (p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, kind } : l)) }));

export const moveLine = (s: ComicState, id: string, x: number, y: number) =>
  updatePanel(s, (p) => ({ ...p, lines: p.lines.map((l) => (l.id === id ? { ...l, x: clamp(x, 0, 1), y: clamp(y, 0, 1) } : l)) }));

export function removeLine(s: ComicState, id: string): ComicState {
  const next = updatePanel(s, (p) => ({ ...p, lines: p.lines.filter((l) => l.id !== id) }));
  return next.editing === id ? { ...next, editing: null } : next;
}

export const setBackground = (s: ComicState, background: string | null) => updatePanel(s, (p) => ({ ...p, background }));

export const edit = (s: ComicState, id: string | null): ComicState => ({ ...s, editing: id, picked: null });
export const pick = (s: ComicState, id: string | null): ComicState => ({ ...s, picked: id, editing: null });
export const open = (s: ComicState, strip: Strip): ComicState => ({ ...s, strip, panelIndex: 0, editing: null });
export const reset = (s: ComicState): ComicState => ({ ...s, strip: emptyStrip(), panelIndex: 0, editing: null });

/**
 * Whatever a tap at (x, y) - fractions of the panel - landed on, or null. Balloons win ties
 * against characters: when they overlap the words are what a person means to grab.
 */
export function nearest(panel: Panel, x: number, y: number): string | null {
  const reach = 0.13;
  const by = (a: { x: number; y: number }) => Math.abs(a.x - x) + Math.abs(a.y - y);
  const line = panel.lines
    .filter((l) => Math.abs(l.x - x) < reach * 2 && Math.abs(l.y - y) < reach)
    .sort((a, b) => by(a) - by(b))[0];
  if (line) return line.id;
  const actor = panel.actors
    .filter((a) => Math.abs(a.x - x) < reach * a.scale && Math.abs(a.y - y) < reach * a.scale)
    .sort((a, b) => by(a) - by(b))[0];
  return actor?.id ?? null;
}

/** Saving under a name that already exists replaces it (case-insensitive), newest first. */
export const saveInto = (list: Strip[], strip: Strip) => [strip, ...list.filter((s) => s.name.toLowerCase() !== strip.name.toLowerCase())];
export const deleteFrom = (list: Strip[], name: string) => list.filter((s) => s.name.toLowerCase() !== name.toLowerCase());

/** Reads a saved strip leniently, like `ignoreUnknownKeys` with defaults. */
export function parseStrip(raw: unknown): Strip | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);
  const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
  const opt = (v: unknown) => (typeof v === "string" ? v : null);
  const kind = (v: unknown): Balloon => (BALLOONS.includes(v as Balloon) ? (v as Balloon) : "Speech");
  const panels = (Array.isArray(r.panels) ? r.panels : []).map((p, i): Panel => {
    const o = (p ?? {}) as Record<string, unknown>;
    return {
      id: str(o.id, String(i + 1)),
      background: opt(o.background),
      actors: (Array.isArray(o.actors) ? o.actors : []).map((a): Actor => {
        const q = (a ?? {}) as Record<string, unknown>;
        return {
          id: str(q.id, `a${nano()}`),
          heroKey: str(q.heroKey),
          heroName: str(q.heroName),
          portrait: opt(q.portrait),
          figure: opt(q.figure),
          x: num(q.x, 0.5),
          y: num(q.y, 0.6),
          scale: num(q.scale, 1),
          flipped: q.flipped === true,
        };
      }),
      lines: (Array.isArray(o.lines) ? o.lines : []).map((l): Line => {
        const q = (l ?? {}) as Record<string, unknown>;
        return { id: str(q.id, `l${nano()}`), text: str(q.text), kind: kind(q.kind), x: num(q.x, 0.5), y: num(q.y, 0.18) };
      }),
    };
  });
  return { name: str(r.name), panels: panels.length ? panels : emptyStrip().panels };
}

/** Every stored picture a strip refers to. */
export function stripPictures(strip: Strip): string[] {
  return strip.panels.flatMap((p) => [p.background, ...p.actors.map((a) => a.figure)]).filter((x): x is string => !!x);
}
