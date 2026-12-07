// The tactics board's data and every change to it, as pure functions.
// Port of ui/board/BoardModels.kt and the state logic of BoardViewModel.kt.

/** Which side a token belongs to. */
export type Side = "Ours" | "Theirs";
export const SIDES: Side[] = ["Ours", "Theirs"];

/** What a drag on the board does. */
export type Tool = "Move" | "Arrow";
export const TOOLS: Tool[] = ["Move", "Arrow"];

/** One hero on the board. Positions are fractions of the board, not pixels. */
export interface Token {
  id: string;
  heroKey: string;
  heroName: string;
  portrait: string | null;
  side: Side;
  x: number;
  y: number;
}

/** A movement, drawn from where something is to where it goes. Fractions, like a token. */
export interface Arrow {
  id: string;
  side: Side;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

/** One moment in the plan: a whole board, not a diff. */
export interface Frame {
  id: string;
  caption: string;
  tokens: Token[];
  arrows: Arrow[];
}

export interface Board {
  name: string;
  /** The picture behind the tokens (a map URL or a stored `idb:` picture); null draws a grid. */
  background: string | null;
  frames: Frame[];
}

import type { RosterHero } from "../../common/portraits";
export type { RosterHero };

export interface BoardState {
  board: Board;
  frameIndex: number;
  /** Which team the next hero added joins. */
  adding: Side;
  tool: Tool;
}

export function emptyBoard(): Board {
  return { name: "", background: null, frames: [{ id: "1", caption: "", tokens: [], arrows: [] }] };
}

export function initialState(): BoardState {
  return { board: emptyBoard(), frameIndex: 0, adding: "Ours", tool: "Move" };
}

let counter = 0;
/** Stands in for System.nanoTime(): unique within the session and increasing. */
export function nextId(): string {
  counter = (counter + 1) % 1000;
  // A shared room has several people adding tokens at once: a random tail keeps two ids made
  // in the same millisecond on different machines apart.
  const tail = Math.floor(Math.random() * 36 ** 4).toString(36).padStart(4, "0");
  return `${Date.now()}${String(counter).padStart(3, "0")}${tail}`;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function frameAt(board: Board, index: number): Frame {
  return board.frames[index] ?? board.frames[0];
}

export function currentFrame(state: BoardState): Frame {
  return frameAt(state.board, state.frameIndex);
}

/**
 * Heroes already on the team currently being placed. A team cannot field the same hero
 * twice; the other team is unaffected.
 */
export function alreadyPlaced(state: BoardState): Set<string> {
  return new Set(currentFrame(state).tokens.filter((t) => t.side === state.adding).map((t) => t.heroKey));
}

function editFrame(state: BoardState, change: (f: Frame) => Frame): BoardState {
  const frames = state.board.frames.slice();
  frames[state.frameIndex] = change(currentFrame(state));
  return { ...state, board: { ...state.board, frames } };
}

export function addArrow(state: BoardState, fromX: number, fromY: number, toX: number, toY: number): BoardState {
  return editFrame(state, (f) => ({
    ...f,
    arrows: [
      ...f.arrows,
      { id: nextId(), side: state.adding, fromX: clamp01(fromX), fromY: clamp01(fromY), toX: clamp01(toX), toY: clamp01(toY) },
    ],
  }));
}

/** Arrows are drawn faster than they are aimed, so undo is the tool that gets used. */
export function undoArrow(state: BoardState): BoardState {
  return editFrame(state, (f) => ({ ...f, arrows: f.arrows.slice(0, -1) }));
}

export function addHero(state: BoardState, hero: RosterHero): BoardState {
  return editFrame(state, (f) => {
    if (f.tokens.some((t) => t.side === state.adding && t.heroKey === hero.key)) return f;
    const n = f.tokens.length;
    return {
      ...f,
      tokens: [
        ...f.tokens,
        {
          id: `${hero.key}-${nextId()}`,
          heroKey: hero.key,
          heroName: hero.name,
          portrait: hero.portrait,
          side: state.adding,
          // Dropped at the top left rather than on top of whatever was placed last.
          x: 0.12 + (n % 6) * 0.13,
          y: 0.12 + Math.floor(n / 6) * 0.12,
        },
      ],
    };
  });
}

export function moveToken(state: BoardState, id: string, x: number, y: number): BoardState {
  return editFrame(state, (f) => ({
    ...f,
    tokens: f.tokens.map((t) => (t.id === id ? { ...t, x: clamp01(x), y: clamp01(y) } : t)),
  }));
}

export function removeToken(state: BoardState, id: string): BoardState {
  return editFrame(state, (f) => ({ ...f, tokens: f.tokens.filter((t) => t.id !== id) }));
}

/**
 * Takes a hero of the team being placed off the board: the second tap on the same face in
 * the hero strip undoes the first, which is the one way to remove that needs no gesture.
 */
export function removeHero(state: BoardState, heroKey: string): BoardState {
  return editFrame(state, (f) => ({
    ...f,
    tokens: f.tokens.filter((t) => !(t.side === state.adding && t.heroKey === heroKey)),
  }));
}

export function setCaption(state: BoardState, text: string): BoardState {
  return editFrame(state, (f) => ({ ...f, caption: text }));
}

/** A new phase starts as a copy of this one: you move what changed, not everything. */
export function addFrame(state: BoardState): BoardState {
  const copy: Frame = { ...currentFrame(state), id: nextId(), caption: "" };
  const frames = state.board.frames.slice();
  frames.splice(state.frameIndex + 1, 0, copy);
  return { ...state, board: { ...state.board, frames }, frameIndex: state.frameIndex + 1 };
}

export function removeFrame(state: BoardState): BoardState {
  if (state.board.frames.length <= 1) return state;
  const frames = state.board.frames.filter((_, i) => i !== state.frameIndex);
  return { ...state, board: { ...state.board, frames }, frameIndex: Math.min(state.frameIndex, frames.length - 1) };
}

export function selectFrame(state: BoardState, index: number): BoardState {
  return { ...state, frameIndex: Math.min(Math.max(index, 0), state.board.frames.length - 1) };
}

/** Saving under a name that already exists replaces it (case-insensitive), newest first. */
export function saveInto(list: Board[], board: Board): Board[] {
  return [board, ...list.filter((b) => b.name.toLowerCase() !== board.name.toLowerCase())];
}

export function deleteFrom(list: Board[], name: string): Board[] {
  return list.filter((b) => b.name.toLowerCase() !== name.toLowerCase());
}

/** Reads a saved board leniently, like `ignoreUnknownKeys` with defaults. */
export function parseBoard(raw: unknown): Board | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const side = (v: unknown): Side => (v === "Theirs" ? "Theirs" : "Ours");
  const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);
  const str = (v: unknown, d = "") => (typeof v === "string" ? v : d);
  const frames = Array.isArray(r.frames)
    ? r.frames.map((f, i): Frame => {
        const fr = (f ?? {}) as Record<string, unknown>;
        return {
          id: str(fr.id, String(i + 1)),
          caption: str(fr.caption),
          tokens: (Array.isArray(fr.tokens) ? fr.tokens : []).map((t): Token => {
            const o = (t ?? {}) as Record<string, unknown>;
            return {
              id: str(o.id, nextId()),
              heroKey: str(o.heroKey),
              heroName: str(o.heroName),
              portrait: typeof o.portrait === "string" ? o.portrait : null,
              side: side(o.side),
              x: num(o.x, 0.5),
              y: num(o.y, 0.5),
            };
          }),
          arrows: (Array.isArray(fr.arrows) ? fr.arrows : []).map((a): Arrow => {
            const o = (a ?? {}) as Record<string, unknown>;
            return {
              id: str(o.id, nextId()),
              side: side(o.side),
              fromX: num(o.fromX, 0),
              fromY: num(o.fromY, 0),
              toX: num(o.toX, 0),
              toY: num(o.toY, 0),
            };
          }),
        };
      })
    : [];
  return {
    name: str(r.name),
    background: typeof r.background === "string" ? r.background : null,
    frames: frames.length ? frames : emptyBoard().frames,
  };
}
