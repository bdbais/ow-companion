// What travels between the people sharing a board, and how a board absorbs it.
//
// Pure functions, no DOM and no imports beyond types: the browser and the Cloudflare
// Durable Object that hosts the room (site/room.js) run this same file, so they can never
// disagree about what an operation means.
//
// Changes go as small operations keyed by id - one token moved, one token removed - rather
// than as whole boards. Two teammates dragging two different tokens at the same moment then
// both get their way; only two hands on the very same token compete, and the last one wins.
import type { Arrow, Board, Frame, Token } from "./model";

export type Op =
  | { t: "token"; f: string; token: Token }
  | { t: "untoken"; f: string; id: string }
  | { t: "arrows"; f: string; arrows: Arrow[] }
  | { t: "caption"; f: string; caption: string }
  | { t: "frames"; frames: Frame[] }
  | { t: "background"; value: string | null }
  | { t: "name"; value: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The operations that turn `before` into `after`. Empty when nothing visible changed. */
export function diff(before: Board, after: Board): Op[] {
  const ops: Op[] = [];
  if (before.name !== after.name) ops.push({ t: "name", value: after.name });
  if (before.background !== after.background) ops.push({ t: "background", value: after.background });

  const ids = (b: Board) => b.frames.map((f) => f.id).join("|");
  if (ids(before) !== ids(after)) {
    // A phase added, removed or a whole plan loaded: rare, so it goes in one piece.
    ops.push({ t: "frames", frames: after.frames });
    return ops;
  }
  after.frames.forEach((frame, i) => {
    const old = before.frames[i];
    if (old.caption !== frame.caption) ops.push({ t: "caption", f: frame.id, caption: frame.caption });
    if (!same(old.arrows, frame.arrows)) ops.push({ t: "arrows", f: frame.id, arrows: frame.arrows });
    const was = new Map(old.tokens.map((tk) => [tk.id, tk]));
    for (const tk of frame.tokens) {
      const prev = was.get(tk.id);
      if (!prev || !same(prev, tk)) ops.push({ t: "token", f: frame.id, token: tk });
      was.delete(tk.id);
    }
    for (const id of was.keys()) ops.push({ t: "untoken", f: frame.id, id });
  });
  return ops;
}

function editFrame(board: Board, id: string, change: (f: Frame) => Frame): Board {
  const at = board.frames.findIndex((f) => f.id === id);
  // A phase someone else just deleted: the change has nowhere to go and is dropped.
  if (at < 0) return board;
  const frames = board.frames.slice();
  frames[at] = change(frames[at]);
  return { ...board, frames };
}

/** The board with one operation applied. */
export function apply(board: Board, op: Op): Board {
  switch (op.t) {
    case "name":
      return { ...board, name: op.value };
    case "background":
      return { ...board, background: op.value };
    case "frames":
      return { ...board, frames: op.frames };
    case "caption":
      return editFrame(board, op.f, (f) => ({ ...f, caption: op.caption }));
    case "arrows":
      return editFrame(board, op.f, (f) => ({ ...f, arrows: op.arrows }));
    case "token":
      return editFrame(board, op.f, (f) => {
        const at = f.tokens.findIndex((tk) => tk.id === op.token.id);
        const tokens = f.tokens.slice();
        if (at < 0) tokens.push(op.token);
        else tokens[at] = op.token;
        return { ...f, tokens };
      });
    case "untoken":
      return editFrame(board, op.f, (f) => ({ ...f, tokens: f.tokens.filter((tk) => tk.id !== op.id) }));
  }
}

// ---- Validation -------------------------------------------------------------------------
// Everything below runs on the server too, on input from anyone who has the room code.
// Nothing is trusted: every field is checked for type and size, and anything else is
// dropped, so a room can only ever hold a board this app could have drawn.

export const LIMITS = {
  frames: 30,
  tokensPerFrame: 30,
  arrowsPerFrame: 60,
  text: 200,
  id: 40,
  /** A map picture sent as a data URL; plain map addresses are short. */
  background: 1_200_000,
};

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const frac = (v: unknown) => (isNum(v) ? Math.min(1, Math.max(0, v)) : null);
const str = (v: unknown, max: number) => (typeof v === "string" && v.length <= max ? v : null);
const side = (v: unknown) => (v === "Ours" || v === "Theirs" ? v : null);

function token(v: unknown): Token | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id, LIMITS.id), heroKey = str(o.heroKey, LIMITS.id), heroName = str(o.heroName, LIMITS.text);
  const s = side(o.side), x = frac(o.x), y = frac(o.y);
  const portrait = o.portrait === null ? null : str(o.portrait, LIMITS.text);
  if (!id || !heroKey || heroName === null || !s || x === null || y === null || portrait === undefined) return null;
  if (o.portrait !== null && portrait === null) return null;
  return { id, heroKey, heroName, portrait, side: s, x, y };
}

function arrow(v: unknown): Arrow | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id, LIMITS.id), s = side(o.side);
  const fromX = frac(o.fromX), fromY = frac(o.fromY), toX = frac(o.toX), toY = frac(o.toY);
  if (!id || !s || fromX === null || fromY === null || toX === null || toY === null) return null;
  return { id, side: s, fromX, fromY, toX, toY };
}

function list<T>(v: unknown, max: number, item: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) {
    const ok = item(x);
    if (!ok) return null;
    out.push(ok);
  }
  return out;
}

function frame(v: unknown): Frame | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = str(o.id, LIMITS.id), caption = str(o.caption, LIMITS.text);
  const tokens = list(o.tokens, LIMITS.tokensPerFrame, token);
  const arrows = list(o.arrows, LIMITS.arrowsPerFrame, arrow);
  if (!id || caption === null || !tokens || !arrows) return null;
  return { id, caption, tokens, arrows };
}

/**
 * A background is either a map picture this app serves or a JPEG/PNG/WebP data URL of a
 * bounded size. Nothing else may end up as an image source on a teammate's screen.
 */
function background(v: unknown): string | null | undefined {
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  if (/^\/app\/maps\/[a-z0-9-]+\.(webp|png|jpg)$/.test(v)) return v;
  if (v.length <= LIMITS.background && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
  return undefined;
}

export function validBoard(v: unknown): Board | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name, LIMITS.text);
  const bg = background(o.background);
  const frames = list(o.frames, LIMITS.frames, frame);
  if (name === null || bg === undefined || !frames || frames.length === 0) return null;
  return { name, background: bg, frames };
}

export function validOp(v: unknown): Op | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  switch (o.t) {
    case "name": {
      const value = str(o.value, LIMITS.text);
      return value === null ? null : { t: "name", value };
    }
    case "background": {
      const value = background(o.value);
      return value === undefined ? null : { t: "background", value };
    }
    case "frames": {
      const frames = list(o.frames, LIMITS.frames, frame);
      return frames && frames.length ? { t: "frames", frames } : null;
    }
    case "caption": {
      const f = str(o.f, LIMITS.id), caption = str(o.caption, LIMITS.text);
      return f && caption !== null ? { t: "caption", f, caption } : null;
    }
    case "arrows": {
      const f = str(o.f, LIMITS.id), arrows = list(o.arrows, LIMITS.arrowsPerFrame, arrow);
      return f && arrows ? { t: "arrows", f, arrows } : null;
    }
    case "token": {
      const f = str(o.f, LIMITS.id), tk = token(o.token);
      return f && tk ? { t: "token", f, token: tk } : null;
    }
    case "untoken": {
      const f = str(o.f, LIMITS.id), id = str(o.id, LIMITS.id);
      return f && id ? { t: "untoken", f, id } : null;
    }
    default:
      return null;
  }
}

/** Codes people read out over voice: no 0/O, 1/I/L, no vowels to spell words by accident. */
export const CODE_ALPHABET = "BCDFGHJKMNPQRSTVWXZ23456789";
export const CODE_LENGTH = 6;
export const isRoomCode = (v: string) => new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(v);
export const normaliseCode = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
