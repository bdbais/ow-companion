// Draws one panel. The only place a panel is ever drawn. Port of ui/comics/ComicPainter.kt.
//
// The editor draws through this on screen and the exporter draws through it into a PNG, a
// PDF and a clip, so what you arrange is what comes out - down to where a balloon's tail
// lands. Everything is relative to the panel's own width and height, never fixed pixels.
import { loadedImage, loadedPortrait } from "../../common/portraits";
import type { Actor, Line, Panel } from "./model";

/** Panel proportions, and the size the exporter uses. Landscape, like a comic tier. */
export const PANEL_WIDTH = 1200;
export const PANEL_HEIGHT = 800;
export const INK = "#12131A";
export const PAPER = "#F6F1E4";

const FONT = `"Barlow", "Segoe UI", sans-serif`;

export function drawPanel(ctx: CanvasRenderingContext2D, panel: Panel, w: number, h: number): void {
  ctx.save();
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  background(ctx, panel, w, h);
  for (const actor of panel.actors) drawActor(ctx, actor, w, h);
  for (const line of panel.lines) balloon(ctx, line, panel.actors, w, h);

  // The border last, so nothing placed near the edge paints over it.
  const stroke = h * 0.012;
  ctx.strokeStyle = INK;
  ctx.lineWidth = stroke;
  ctx.strokeRect(stroke / 2, stroke / 2, w - stroke, h - stroke);
  ctx.restore();
}

function background(ctx: CanvasRenderingContext2D, panel: Panel, w: number, h: number) {
  if (!panel.background) {
    // Speed lines rather than a flat rectangle: an empty panel still reads as a panel.
    ctx.strokeStyle = "rgba(0,0,0,0.078)";
    ctx.lineWidth = h * 0.004;
    ctx.beginPath();
    for (let x = -w; x < w * 2; x += w * 0.055) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w * 0.35, h);
    }
    ctx.stroke();
    return;
  }
  const image = loadedImage(panel.background);
  if (!image) return;
  // Filled rather than letterboxed: a comic panel is a crop of a scene.
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const cw = w / scale;
  const ch = h / scale;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, (image.naturalWidth - cw) / 2, (image.naturalHeight - ch) / 2, cw, ch, 0, 0, w, h);
}

function drawActor(ctx: CanvasRenderingContext2D, actor: Actor, w: number, h: number) {
  if (actor.figure) {
    figure(ctx, actor, w, h);
    return;
  }
  const face = loadedPortrait(actor.portrait);
  if (!face) return;
  const size = h * 0.42 * actor.scale;
  const cx = actor.x * w;
  const cy = actor.y * h;

  ctx.save();
  // Clipped to the oval the ring is drawn on, so it is a character, not a sticker.
  ctx.beginPath();
  ctx.ellipse(cx, cy, size / 2, size / 2, 0, 0, Math.PI * 2);
  ctx.clip();
  if (actor.flipped) {
    // Mirrored about the character's own centre, so flipping does not move them.
    ctx.translate(cx, cy);
    ctx.scale(-1, 1);
    ctx.translate(-cx, -cy);
  }
  ctx.drawImage(face, cx - size / 2, cy - size / 2, size, size);
  ctx.restore();

  ctx.strokeStyle = INK;
  ctx.lineWidth = h * 0.008;
  ctx.beginPath();
  ctx.ellipse(cx, cy, size / 2, size / 2, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** A generated silhouette, drawn whole and standing on its position (its feet). */
function figure(ctx: CanvasRenderingContext2D, actor: Actor, w: number, h: number) {
  const cutout = loadedImage(actor.figure);
  if (!cutout) return;
  const tall = h * 0.62 * actor.scale;
  const wide = (tall * cutout.naturalWidth) / cutout.naturalHeight;
  const cx = actor.x * w;
  const feet = actor.y * h;
  ctx.save();
  if (actor.flipped) {
    ctx.translate(cx, feet);
    ctx.scale(-1, 1);
    ctx.translate(-cx, -feet);
  }
  ctx.drawImage(cutout, cx - wide / 2, feet - tall, wide, tall);
  ctx.restore();
}

/** Word-wraps text to `max` pixels, honouring the reader's own line breaks. */
export function wrap(measure: (s: string) => number, text: string, max: number): string[] {
  const out: string[] = [];
  for (const paragraph of text.split("\n")) {
    const words = paragraph.split(/(\s+)/).filter((x) => x.length);
    let line = "";
    for (const word of words) {
      const candidate = line + word;
      if (measure(candidate.trimEnd()) <= max || line.trim() === "") {
        if (measure(candidate.trimEnd()) > max && line.trim() === "") {
          // A single word wider than the balloon: break it by characters, as StaticLayout does.
          let chunk = "";
          for (const ch of Array.from(word)) {
            if (measure(chunk + ch) > max && chunk) {
              out.push(chunk);
              chunk = ch;
            } else chunk += ch;
          }
          line = chunk;
        } else line = candidate;
      } else {
        out.push(line.trimEnd());
        line = /^\s+$/.test(word) ? "" : word;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

function balloon(ctx: CanvasRenderingContext2D, line: Line, actors: Actor[], w: number, h: number) {
  if (!line.text.trim()) return;
  const shout = line.kind === "Shout";
  const size = h * (shout ? 0.062 : 0.052);
  ctx.font = `${shout ? 700 : 400} ${size}px ${FONT}`;
  const lines = wrap((s) => ctx.measureText(s).width, line.text, w * 0.44);
  const lineHeight = size * 1.17;

  // The bubble hugs the text it actually got, not the width it was allowed.
  const widest = Math.max(0, ...lines.map((l) => ctx.measureText(l).width));
  const padX = h * 0.035;
  const padY = h * 0.028;
  const boxW = widest + padX * 2;
  const boxH = lines.length * lineHeight + padY * 2;

  // Kept inside the panel: a balloon dragged to the edge stops rather than being cut.
  const margin = h * 0.03;
  const cx = Math.min(Math.max(line.x * w, boxW / 2 + margin), w - boxW / 2 - margin);
  const cy = Math.min(Math.max(line.y * h, boxH / 2 + margin), h - boxH / 2 - margin);
  const box = { left: cx - boxW / 2, top: cy - boxH / 2, right: cx + boxW / 2, bottom: cy + boxH / 2, width: boxW, height: boxH, cx, cy };

  ctx.fillStyle = PAPER;
  ctx.strokeStyle = INK;
  ctx.lineWidth = h * 0.008;
  ctx.lineJoin = "round";

  const rounded = (r: number) => {
    const p = new Path2D();
    p.roundRect(box.left, box.top, box.width, box.height, Math.min(r, box.height / 2, box.width / 2));
    return p;
  };

  switch (line.kind) {
    case "Caption": {
      ctx.fillRect(box.left, box.top, box.width, box.height);
      ctx.strokeRect(box.left, box.top, box.width, box.height);
      break;
    }
    case "Shout": {
      const spikes = burst(box);
      ctx.fill(spikes);
      ctx.stroke(spikes);
      break;
    }
    case "Thought": {
      const shape = rounded(boxH / 2);
      ctx.fill(shape);
      ctx.stroke(shape);
      trailOfBubbles(ctx, box, aimedAt(box, actors, w), h);
      break;
    }
    case "Speech": {
      const shape = rounded(h * 0.05);
      ctx.fill(shape);
      const t = tail(box, aimedAt(box, actors, w), h);
      // Filled before the outline and with the box redrawn over the seam, so the tail joins.
      ctx.fill(t);
      ctx.stroke(t);
      ctx.fill(shape);
      ctx.stroke(shape);
      break;
    }
  }

  ctx.fillStyle = INK;
  ctx.textBaseline = "top";
  // Android's StaticLayout puts the first baseline a little below the top; 0.08 em matches.
  const top = box.top + padY + size * 0.08;
  lines.forEach((text, i) => {
    const y = top + i * lineHeight;
    if (line.kind === "Caption") {
      ctx.textAlign = "left";
      ctx.fillText(text, box.left + padX, y);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(text, box.cx, y);
    }
  });
  ctx.textAlign = "left";
}

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number; cx: number; cy: number };

/** Where along the bubble's underside the pointer starts: towards the nearest character. */
function aimedAt(box: Box, actors: Actor[], w: number): number {
  if (!actors.length || box.width <= 0) return 0.5;
  const speaker = actors.reduce((best, a) => (Math.abs(a.x * w - box.cx) < Math.abs(best.x * w - box.cx) ? a : best));
  return (speaker.x * w - box.left) / box.width;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A pointer from the bubble's underside down towards whoever is speaking. */
function tail(box: Box, at: number, h: number): Path2D {
  const x = box.left + box.width * clamp(at, 0.15, 0.85);
  const spread = h * 0.045;
  const drop = h * 0.075;
  const p = new Path2D();
  p.moveTo(x - spread, box.bottom - h * 0.01);
  p.lineTo(x + spread * 0.35, box.bottom - h * 0.01);
  p.lineTo(x - spread * 0.5, box.bottom + drop);
  p.closePath();
  return p;
}

/** Three shrinking circles: the tail of a thought, which is not a pointer. */
function trailOfBubbles(ctx: CanvasRenderingContext2D, box: Box, at: number, h: number) {
  const x = box.left + box.width * clamp(at, 0.15, 0.85);
  let y = box.bottom + h * 0.02;
  let radius = h * 0.022;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    y += radius * 2.1;
    radius *= 0.66;
  }
}

/** The jagged outline of a shout. */
function burst(box: Box): Path2D {
  const rx = box.width / 2;
  const ry = box.height / 2;
  const points = 18;
  const p = new Path2D();
  for (let i = 0; i < points; i++) {
    const angle = (Math.PI * 2 * i) / points;
    const reach = i % 2 === 0 ? 1.18 : 0.92;
    const x = box.cx + Math.cos(angle) * rx * reach;
    const y = box.cy + Math.sin(angle) * ry * reach;
    if (i === 0) p.moveTo(x, y);
    else p.lineTo(x, y);
  }
  p.closePath();
  return p;
}
