/**
 * Le stanze della lavagna condivisa.
 *
 * Una stanza è un Durable Object per codice: tiene la lavagna, la gira a chiunque entri e
 * inoltra a tutti gli altri ogni modifica di ciascuno. Fa anche da centralino per la voce:
 * passa i messaggi WebRTC da un browser all'altro, ma l'audio non lo vede mai, perché viaggia
 * direttamente tra i giocatori.
 *
 * Chi ha il codice può cambiare la lavagna, e nient'altro: ogni operazione passa da
 * validOp/validBoard (gli stessi controlli del browser, web/src/screens/board/roomOps.ts),
 * con tetti su dimensione dei messaggi, frequenza e numero di persone. Una stanza vuota per
 * un giorno si cancella da sola.
 *
 * Rotte, tutte sotto /app/api/room:
 *   POST /app/api/room              crea una stanza con la lavagna nel corpo → { code }
 *   GET  /app/api/room/<CODE>/ws    WebSocket verso la stanza (404 se non esiste)
 */
import { DurableObject } from "cloudflare:workers";
import { apply, CODE_ALPHABET, CODE_LENGTH, isRoomCode, validBoard, validOp } from "../web/src/screens/board/roomOps.ts";

const ALLOWED_ORIGINS = new Set(["https://owcompanion.bais.info", "http://localhost:5174"]);
const MAX_PEOPLE = 10;
const MAX_MESSAGE = 1_300_000; // una mappa caricata dal dispositivo, compressa
const MAX_SMALL_MESSAGE = 64_000;
const RATE_PER_SECOND = 40; // un trascinamento manda una ventina di mosse al secondo
const SAVE_EVERY_MS = 2000;
const IDLE_LIFETIME_MS = 24 * 60 * 60 * 1000;
const COLORS = ["#F99E1A", "#0E86CA", "#4CC97E", "#D6403A", "#A66BF0", "#F0D24C", "#3FD1C9", "#F07AB4", "#9BA7B8", "#FF7A3D"];

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function cors(request) {
  const origin = request.headers.get("origin");
  return origin && ALLOWED_ORIGINS.has(origin)
    ? { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type", vary: "Origin" }
    : { vary: "Origin" };
}

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

/** Il punto d'ingresso dal Worker per tutto ciò che sta sotto /app/api/room. */
export async function handleRoom(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  // Una pagina di un altro sito non deve poter aprire o riempire stanze a nome di nessuno.
  // Le GET della stessa origine arrivano senza Origin; POST e WebSocket ce l'hanno sempre.
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ error: "origin" }, 403);
  if (!origin && request.method !== "GET") return json({ error: "origin" }, 403);

  if (url.pathname === "/app/api/room" && request.method === "POST") {
    const text = await request.text();
    if (text.length > MAX_MESSAGE) return json({ error: "too large" }, 413, cors(request));
    let board;
    try {
      board = validBoard(JSON.parse(text).board);
    } catch {
      board = null;
    }
    if (!board) return json({ error: "bad board" }, 400, cors(request));
    // Un codice già in uso è improbabile ma possibile: si riprova.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      const res = await stub.fetch("https://room/init", { method: "POST", body: JSON.stringify({ board }) });
      if (res.status === 201) return json({ code }, 201, cors(request));
    }
    return json({ error: "busy" }, 503, cors(request));
  }

  const status = url.pathname.match(/^\/app\/api\/room\/([A-Z0-9]+)$/);
  if (status && request.method === "GET") {
    if (!isRoomCode(status[1])) return json({ exists: false }, 200, cors(request));
    const res = await env.ROOMS.get(env.ROOMS.idFromName(status[1])).fetch("https://room/status");
    return json(await res.json(), 200, cors(request));
  }

  const m = url.pathname.match(/^\/app\/api\/room\/([A-Z0-9]+)\/ws$/);
  if (m && request.method === "GET") {
    if (!origin) return json({ error: "origin" }, 403);
    if (!isRoomCode(m[1])) return json({ error: "not found" }, 404);
    if (request.headers.get("upgrade") !== "websocket") return json({ error: "websocket expected" }, 426);
    const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
    return stub.fetch(request);
  }
  return json({ error: "not found" }, 404, cors(request));
}

export class BoardRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.board = null; // caricata alla prima richiesta, anche dopo l'ibernazione
    this.dirty = false;
    this.rates = new Map(); // socket -> { second, count }; si perde con l'ibernazione, va bene
  }

  async load() {
    if (this.board === null) this.board = (await this.ctx.storage.get("board")) ?? null;
    return this.board;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/init") {
      if (await this.ctx.storage.get("board")) return new Response("taken", { status: 409 });
      const { board } = await request.json();
      this.board = board;
      await this.ctx.storage.put("board", board);
      // Creata ma mai aperta conta come vuota da subito.
      await this.ctx.storage.put("lastSeen", Date.now());
      await this.ctx.storage.setAlarm(Date.now() + IDLE_LIFETIME_MS);
      return new Response("created", { status: 201 });
    }

    if (url.pathname === "/status") {
      const exists = Boolean(await this.load());
      return Response.json({ exists, full: exists && this.ctx.getWebSockets().length >= MAX_PEOPLE });
    }
    if (!(await this.load())) return new Response("not found", { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_PEOPLE) return new Response("full", { status: 429 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    const taken = new Set(this.ctx.getWebSockets().map((ws) => ws.deserializeAttachment()?.color));
    const color = COLORS.find((c) => !taken.has(c)) ?? COLORS[0];
    const id = crypto.randomUUID().slice(0, 8);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ id, color, name: "", voice: false, ready: false });
    return new Response(null, { status: 101, webSocket: client });
  }

  people() {
    return this.ctx
      .getWebSockets()
      .map((ws) => ws.deserializeAttachment())
      .filter((p) => p?.ready)
      .map(({ id, color, name, voice }) => ({ id, color, name, voice }));
  }

  broadcast(message, except) {
    const text = JSON.stringify(message);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || !ws.deserializeAttachment()?.ready) continue;
      try {
        ws.send(text);
      } catch {
        // Un socket che sta chiudendo: se ne accorgerà webSocketClose.
      }
    }
  }

  tooFast(ws) {
    const now = Math.floor(Date.now() / 1000);
    const r = this.rates.get(ws);
    if (!r || r.second !== now) {
      this.rates.set(ws, { second: now, count: 1 });
      return false;
    }
    r.count += 1;
    return r.count > RATE_PER_SECOND;
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return ws.close(1009, "too large");
    if (this.tooFast(ws)) return; // si scarta in silenzio: chi trascina manda comunque la posizione finale
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (raw.length > MAX_SMALL_MESSAGE && !(msg?.type === "op" && msg.op?.t === "background")) {
      return ws.close(1009, "too large");
    }
    const me = ws.deserializeAttachment();
    await this.load();

    switch (msg?.type) {
      case "hello": {
        const name = typeof msg.name === "string" ? msg.name.trim().slice(0, 24) : "";
        ws.serializeAttachment({ ...me, name, ready: true });
        ws.send(JSON.stringify({ type: "welcome", you: me.id, color: me.color, board: this.board, people: this.people() }));
        this.broadcast({ type: "people", people: this.people() }, ws);
        return;
      }
      case "op": {
        if (!me.ready) return;
        const op = validOp(msg.op);
        if (!op) return;
        this.board = apply(this.board, op);
        this.broadcast({ type: "op", op, by: me.id }, ws);
        if (!this.dirty) {
          this.dirty = true;
          await this.ctx.storage.setAlarm(Date.now() + SAVE_EVERY_MS);
        }
        return;
      }
      case "voice": {
        ws.serializeAttachment({ ...me, voice: msg.on === true });
        this.broadcast({ type: "people", people: this.people() });
        return;
      }
      case "rtc": {
        // Solo verso un'altra persona della stanza, solo descrizioni e candidati WebRTC.
        if (typeof msg.to !== "string" || !msg.data || typeof msg.data !== "object") return;
        const target = this.ctx.getWebSockets().find((s) => s.deserializeAttachment()?.id === msg.to);
        if (target) target.send(JSON.stringify({ type: "rtc", from: me.id, data: msg.data }));
        return;
      }
    }
  }

  async webSocketClose(ws) {
    this.rates.delete(ws);
    try {
      ws.close();
    } catch {
      // già chiuso
    }
    this.broadcast({ type: "people", people: this.people().filter((p) => p.id !== ws.deserializeAttachment()?.id) });
    await this.save();
    // L'ultimo che esce fa partire il conto alla rovescia di un giorno.
    if (this.ctx.getWebSockets().filter((s) => s !== ws).length === 0) {
      const now = Date.now();
      await this.ctx.storage.put("lastSeen", now);
      await this.ctx.storage.setAlarm(now + IDLE_LIFETIME_MS);
    }
  }

  async webSocketError(ws) {
    await this.webSocketClose(ws);
  }

  async save() {
    if (this.dirty && this.board) {
      await this.ctx.storage.put("board", this.board);
      this.dirty = false;
    }
  }

  /** Due mestieri: salvare le modifiche a raffica e, a stanza vuota da un giorno, cancellarla. */
  async alarm() {
    await this.load();
    await this.save();
    if (this.ctx.getWebSockets().length > 0) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_LIFETIME_MS);
      return;
    }
    const last = (await this.ctx.storage.get("lastSeen")) ?? 0;
    if (Date.now() - last >= IDLE_LIFETIME_MS) {
      await this.ctx.storage.deleteAll();
      this.board = null;
    } else {
      await this.ctx.storage.setAlarm(last + IDLE_LIFETIME_MS);
    }
  }
}
