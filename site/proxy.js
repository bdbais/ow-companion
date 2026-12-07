/**
 * Proxy per la versione web di OW Companion: GET /app/api/<nome>?...
 *
 * Esiste per un solo motivo: il browser applica CORS e la pagina delle statistiche di
 * Blizzard (overwatch.blizzard.com/<lingua>/rates/) non manda Access-Control-Allow-Origin.
 * OverFast e l'API di GitHub lo mandano, e l'app web li chiama direttamente.
 *
 * Non è un proxy aperto: niente URL arbitrari. Ogni nome ha un host fisso, un percorso
 * fisso e un elenco chiuso di parametri, ciascuno con i valori ammessi. Tutto il resto
 * risponde 400 o 404.
 *
 * Uso nel Worker:
 *   import { handleProxy } from "./proxy.js";
 *   if (url.pathname.startsWith("/app/api/")) return handleProxy(request, env, ctx);
 */

const ALLOWED_ORIGINS = new Set(["https://owcompanion.bais.info", "http://localhost:5174"]);

/** Tetto alla risposta: la pagina delle statistiche pesa circa 170 KB. */
const MAX_BYTES = 4_000_000;

const MAPS = new Set([
  "all-maps",
  "antarctic-peninsula", "busan", "ilios", "lijiang-tower", "nepal", "oasis", "samoa",
  "circuit-royal", "dorado", "havana", "junkertown", "rialto", "route-66",
  "shambali-monastery", "watchpoint-gibraltar",
  "blizzard-world", "eichenwalde", "hollywood", "kings-row", "midtown", "neon-junction",
  "numbani", "paraiso",
  "colosseo", "esperanca", "new-queen-street", "runasapi",
  "aatlis", "new-junk-city", "suravasa",
]);

const ROUTES = {
  rates: {
    upstream: "https://overwatch.blizzard.com/en-us/rates/",
    // Le statistiche cambiano di settimana in settimana: dieci minuti bastano a non
    // martellare Blizzard e restano freschi per chi guarda.
    cacheSeconds: 600,
    // Testo, non HTML: la pagina di Blizzard servita dal nostro dominio non deve mai
    // poter girare come pagina nostra. Il client ne legge solo un attributo.
    contentType: "text/plain; charset=utf-8",
    params: {
      input: new Set(["PC", "Console"]),
      map: MAPS,
      region: new Set(["Europe", "Americas", "Asia"]),
      role: new Set(["All", "tank", "damage", "support"]),
      rq: new Set(["0", "1"]),
      tier: new Set(["All", "Bronze", "Silver", "Gold", "Platinum", "Diamond", "Master", "Grandmaster"]),
    },
    headers: {
      // Con lo user agent di default Blizzard serve un'altra pagina.
      "user-agent":
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
      "accept-language": "en-US,en;q=0.9",
    },
  },
};

function cors(request) {
  const origin = request.headers.get("origin");
  const headers = { vary: "Origin" };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, OPTIONS";
    headers["access-control-max-age"] = "86400";
  }
  return headers;
}

function fail(request, status, message) {
  return new Response(message, {
    status,
    headers: { ...cors(request), "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Legge il corpo fino al tetto; oltre, rifiuta invece di troncare. */
async function readCapped(response) {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) return null;
  const reader = response.body.getReader();
  const parts = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    parts.push(value);
  }
  const body = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    body.set(part, at);
    at += part.byteLength;
  }
  return body;
}

/**
 * Le immagini dell'officina dei fumetti (pollinations.ai).
 *
 * Dal browser pollinations risponde 403 a ogni richiesta con un Origin (vuole un token
 * Turnstile); da server risponde. Si inoltra soltanto il percorso /prompt/<testo> con i
 * parametri che l'app usa, entro limiti fissi: niente altro host, niente altro percorso.
 */
const ART_HOST = "https://image.pollinations.ai";
const ART_MODELS = new Set(["flux", "turbo"]);
const MAX_PROMPT = 1500;
const MAX_IMAGE = 4 * 1024 * 1024;

async function art(request, url) {
  const prompt = decodeURIComponent(url.pathname.slice("/app/api/art/prompt/".length));
  if (!prompt || prompt.length > MAX_PROMPT) return fail(request, 400, "bad prompt");
  const upstream = new URL(`${ART_HOST}/prompt/${encodeURIComponent(prompt)}`);
  const ints = { width: [64, 1024], height: [64, 1024], seed: [0, 2 ** 31 - 1] };
  for (const [key, value] of url.searchParams) {
    if (ints[key]) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < ints[key][0] || n > ints[key][1]) return fail(request, 400, `bad ${key}`);
      upstream.searchParams.set(key, String(n));
    } else if (key === "nologo" && value === "true") {
      upstream.searchParams.set(key, value);
    } else if (key === "model" && ART_MODELS.has(value)) {
      upstream.searchParams.set(key, value);
    } else {
      return fail(request, 400, `parameter not allowed: ${key}`);
    }
  }
  let response;
  try {
    response = await fetch(upstream.toString(), { redirect: "follow" });
  } catch {
    return fail(request, 502, "upstream unreachable");
  }
  // 429 / 5xx passano com'erano: l'app sa già ritentare quando il servizio è occupato.
  if (!response.ok) return fail(request, response.status === 429 ? 429 : 502, `upstream HTTP ${response.status}`);
  const type = response.headers.get("content-type") ?? "";
  if (!/^image\/(jpeg|png|webp)/.test(type)) return fail(request, 502, "upstream did not send an image");
  if (Number(response.headers.get("content-length") ?? "0") > MAX_IMAGE) return fail(request, 502, "image too large");
  return new Response(response.body, {
    status: 200,
    headers: {
      ...cors(request),
      "content-type": type,
      "cache-control": "public, max-age=86400",
      "x-content-type-options": "nosniff",
    },
  });
}

export async function handleProxy(request, env, ctx) {
  const url = new URL(request.url);

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors(request) });
  }
  if (request.method !== "GET") return fail(request, 405, "method not allowed");

  if (url.pathname.startsWith("/app/api/art/prompt/")) return art(request, url);

  const name = url.pathname.replace(/^\/app\/api\//, "").replace(/\/$/, "");
  const route = Object.hasOwn(ROUTES, name) ? ROUTES[name] : null;
  if (!route) return fail(request, 404, "unknown route");

  // Solo i parametri previsti, solo i valori previsti, in un ordine fisso: così la chiave
  // della cache è una sola per ogni combinazione.
  const upstream = new URL(route.upstream);
  for (const key of url.searchParams.keys()) {
    if (!Object.hasOwn(route.params, key)) return fail(request, 400, `parameter not allowed: ${key}`);
  }
  for (const [key, allowed] of Object.entries(route.params)) {
    const value = url.searchParams.get(key);
    if (value === null) continue;
    if (!allowed.has(value)) return fail(request, 400, `value not allowed for ${key}`);
    upstream.searchParams.set(key, value);
  }

  const cache = caches.default;
  const cacheKey = new Request(upstream.toString(), { method: "GET" });
  let body = null;
  const hit = await cache.match(cacheKey);
  if (hit) {
    body = new Uint8Array(await hit.arrayBuffer());
  } else {
    let response;
    try {
      response = await fetch(upstream.toString(), { headers: route.headers, redirect: "follow" });
    } catch {
      return fail(request, 502, "upstream unreachable");
    }
    if (!response.ok) return fail(request, 502, `upstream HTTP ${response.status}`);
    body = await readCapped(response);
    if (body === null) return fail(request, 502, "upstream response too large");
    ctx.waitUntil(
      cache.put(
        cacheKey,
        new Response(body, {
          headers: { "content-type": route.contentType, "cache-control": `public, max-age=${route.cacheSeconds}` },
        }),
      ),
    );
  }

  return new Response(body, {
    status: 200,
    headers: {
      ...cors(request),
      "content-type": route.contentType,
      "cache-control": `public, max-age=${route.cacheSeconds}`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}
