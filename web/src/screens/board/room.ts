// The browser's side of a shared board: open or join a room, send what changes here, apply
// what changes elsewhere. The server is site/room.js; both speak roomOps.ts.
import { signal } from "@preact/signals";
import type { Board } from "./model";
import { apply, diff, isRoomCode, normaliseCode, type Op } from "./roomOps";
import { loadImage } from "../../common/portraits";

export interface Person {
  id: string;
  color: string;
  name: string;
  voice: boolean;
}

export type RoomStatus = "connecting" | "live" | "offline";

export interface RoomState {
  code: string;
  status: RoomStatus;
  you: string | null;
  color: string | null;
  people: Person[];
}

/** Null when this board is not shared. */
export const room = signal<RoomState | null>(null);
/** Why the last attempt to join did not work, for the panel to say. */
export const roomError = signal<"notfound" | "full" | "network" | null>(null);

const DEV = import.meta.env.DEV;
const API = DEV ? "https://owcompanion.bais.info/app/api/room" : "/app/api/room";
const wsUrl = (code: string) =>
  `${DEV ? "wss://owcompanion.bais.info" : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`}/app/api/room/${code}/ws`;

const NAME_KEY = "owc.board.name";
export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.slice(0, 24));
  } catch {
    // Asked again next time.
  }
}

// ---- The board this room is bound to ----------------------------------------------------
let getBoard: () => Board = () => {
  throw new Error("room not bound");
};
let setBoard: (b: Board) => void = () => {};

/** BoardScreen hands over how to read and replace its board. */
export function bindBoard(get: () => Board, set: (b: Board) => void): void {
  getBoard = get;
  setBoard = set;
}

// ---- Connection -------------------------------------------------------------------------
let socket: WebSocket | null = null;
let retry = 0;
let retryTimer: number | undefined;
let leaving = false;
const listeners = new Set<(msg: { type: string; [k: string]: unknown }) => void>();

/** Voice listens for its own messages on the same connection. */
export function onRoomMessage(fn: (msg: { type: string; [k: string]: unknown }) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function send(message: object): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

function connect(code: string, name: string): void {
  clearTimeout(retryTimer);
  const ws = new WebSocket(wsUrl(code));
  socket = ws;
  ws.onopen = () => ws.send(JSON.stringify({ type: "hello", name }));
  ws.onmessage = (event) => {
    let msg: { type: string; [k: string]: unknown };
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (msg.type === "welcome") {
      retry = 0;
      // The room's board replaces the one on screen: everyone in a room sees the same plan.
      setBoard(msg.board as Board);
      room.value = { code, status: "live", you: msg.you as string, color: msg.color as string, people: msg.people as Person[] };
    } else if (msg.type === "op") {
      setBoard(apply(getBoard(), msg.op as Op));
    } else if (msg.type === "people" && room.value) {
      room.value = { ...room.value, people: msg.people as Person[] };
    }
    for (const fn of listeners) fn(msg);
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    if (leaving || !room.value) return;
    room.value = { ...room.value, status: "offline" };
    // Back off, but never further than a quarter of a minute: a teammate waits on this.
    const delay = Math.min(15000, 1000 * 2 ** retry++);
    retryTimer = window.setTimeout(() => {
      if (room.value) {
        room.value = { ...room.value, status: "connecting" };
        connect(code, name);
      }
    }, delay);
  };
}

/** Starts a room holding the board on screen, and joins it. Returns the code or null. */
export async function createRoom(name: string): Promise<string | null> {
  roomError.value = null;
  try {
    const board = await shareable(getBoard());
    const res = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ board }),
    });
    if (!res.ok) throw new Error(String(res.status));
    const { code } = (await res.json()) as { code: string };
    setBoard(board);
    start(code, name);
    return code;
  } catch {
    roomError.value = "network";
    return null;
  }
}

/** Joins an existing room by code. False when there is no such room or it is full. */
export async function joinRoom(input: string, name: string): Promise<boolean> {
  roomError.value = null;
  const code = normaliseCode(input);
  if (!isRoomCode(code)) {
    roomError.value = "notfound";
    return false;
  }
  try {
    const res = await fetch(`${API}/${code}`);
    const status = (await res.json()) as { exists: boolean; full?: boolean };
    if (!status.exists) {
      roomError.value = "notfound";
      return false;
    }
    if (status.full) {
      roomError.value = "full";
      return false;
    }
  } catch {
    roomError.value = "network";
    return false;
  }
  start(code, name);
  return true;
}

function start(code: string, name: string): void {
  leave();
  leaving = false;
  retry = 0;
  room.value = { code, status: "connecting", you: null, color: null, people: [] };
  connect(code, name);
}

export function leave(): void {
  leaving = true;
  clearTimeout(retryTimer);
  flush();
  socket?.close(1000, "leave");
  socket = null;
  room.value = null;
}

// ---- Sending what changed here ------------------------------------------------------------
// A drag produces a move per frame. Moves of the same token are merged and sent at most
// every 50 ms; everything goes through the same queue so the order between, say, adding a
// token and removing it is kept.
const queue = new Map<string, Op>();
let flushTimer: number | undefined;

function keyOf(op: Op): string {
  switch (op.t) {
    case "token":
      return `tk:${op.f}:${op.token.id}`;
    case "untoken":
      return `tk:${op.f}:${op.id}`;
    case "caption":
    case "arrows":
      return `${op.t}:${op.f}`;
    default:
      return op.t;
  }
}

function flush(): void {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  for (const op of queue.values()) send({ type: "op", op });
  queue.clear();
}

function enqueue(op: Op): void {
  const key = keyOf(op);
  queue.delete(key);
  queue.set(key, op);
  flushTimer ??= window.setTimeout(flush, 50);
}

/** Called by BoardScreen on every change it makes itself. */
export function localChange(before: Board, after: Board): void {
  if (!room.value) return;
  for (const op of diff(before, after)) {
    if (op.t === "background" && op.value?.startsWith("idb:")) {
      // A picture stored on this device means nothing to a teammate: it goes as a picture.
      void pictureData(op.value).then((data) => {
        if (!data) return;
        const now = getBoard();
        setBoard({ ...now, background: data });
        enqueue({ t: "background", value: data });
      });
      continue;
    }
    enqueue(op);
  }
}

/** The board as a room can hold it: no device-only picture references. */
async function shareable(board: Board): Promise<Board> {
  if (!board.background?.startsWith("idb:")) return board;
  return { ...board, background: await pictureData(board.background) };
}

/** A stored picture as a JPEG data URL, at most 1280 pixels wide, small enough to send. */
async function pictureData(ref: string): Promise<string | null> {
  const img = await loadImage(ref);
  if (!img) return null;
  const scale = Math.min(1, 1280 / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const quality of [0.8, 0.6, 0.45]) {
    const url = canvas.toDataURL("image/jpeg", quality);
    if (url.length < 1_100_000) return url;
  }
  return null;
}

/** The link a teammate opens to land in this room. */
export function inviteLink(code: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}#/board/room/${code}`;
}
