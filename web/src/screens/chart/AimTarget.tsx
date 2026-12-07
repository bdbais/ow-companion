// Port of ui/chart/AimTarget.kt: the target being shot at, with a draggable crosshair.
//
// Where you aim is half the answer to "how much damage does this weapon do": the same
// shotgun that shreds at centre mass whiffs most of its pellets aimed at the head. The
// hitboxes the simulation tests against are outlined over the figure.

import { useEffect, useRef } from "preact/hooks";
import { CircleHitBox, Enemy, RectHitBox } from "../../sim/enemy";
import figureUrl from "./roadhog_figure.png";

// Where the figure sits in target space, taken from the original chart: 3.3 m tall, its
// left edge 1.55 m left of the target's centreline, its feet 0.6 m below the hitbox floor.
const FIGURE_HEIGHT = 3.3;
const FIGURE_LEFT = -1.55;
const FIGURE_BOTTOM = -0.6;

// View bounds, chosen to frame the whole figure with a little air around it.
export const VIEW_MIN_X = -1.8;
export const VIEW_MAX_X = 1.9;
export const VIEW_MIN_Z = -0.7;
export const VIEW_MAX_Z = 2.9;

const WIDTH = 124;
const HEIGHT = 128;
/** Arrow keys move the crosshair this far; with Shift, ten times as far. */
const KEY_STEP = 0.05;

const enemy = Enemy.roadhog();

let figure: HTMLImageElement | null = null;
function loadFigure(onLoad: () => void): HTMLImageElement {
  if (!figure) {
    figure = new Image();
    figure.src = figureUrl;
  }
  if (!figure.complete) figure.addEventListener("load", onLoad, { once: true });
  return figure;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function AimTarget({
  aimX,
  aimZ,
  onAimChange,
  describedBy,
}: {
  aimX: number;
  aimZ: number;
  onAimChange: (x: number, z: number) => void;
  describedBy?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);

  const draw = () => {
    const el = canvas.current;
    if (!el) return;
    const dpr = window.devicePixelRatio || 1;
    if (el.width !== Math.round(WIDTH * dpr)) {
      el.width = Math.round(WIDTH * dpr);
      el.height = Math.round(HEIGHT * dpr);
    }
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    const style = getComputedStyle(el);
    const hitbox = style.getPropertyValue("--cyan").trim() || "#43C0E0";
    const crosshair = style.getPropertyValue("--orange").trim() || "#F99E1A";
    const ground = style.getPropertyValue("--outline").trim() || "#3A4557";

    const toX = (m: number) => ((m - VIEW_MIN_X) / (VIEW_MAX_X - VIEW_MIN_X)) * WIDTH;
    const toY = (m: number) => ((VIEW_MAX_Z - m) / (VIEW_MAX_Z - VIEW_MIN_Z)) * HEIGHT;

    const image = loadFigure(draw);
    if (image.complete && image.naturalWidth > 0) {
      const figureWidth = (FIGURE_HEIGHT * image.naturalWidth) / image.naturalHeight;
      const left = toX(FIGURE_LEFT);
      const top = toY(FIGURE_BOTTOM + FIGURE_HEIGHT);
      ctx.drawImage(image, left, top, toX(FIGURE_LEFT + figureWidth) - left, toY(FIGURE_BOTTOM) - top);
    }

    ctx.lineWidth = 1;
    ctx.strokeStyle = hitbox;
    ctx.globalAlpha = 0.55;
    if (enemy.body instanceof RectHitBox) {
      const b = enemy.body;
      const left = toX(b.centerX - b.width / 2);
      const top = toY(b.centerZ + b.height / 2);
      ctx.strokeRect(left, top, toX(b.centerX + b.width / 2) - left, toY(b.centerZ - b.height / 2) - top);
    }
    if (enemy.head instanceof CircleHitBox) {
      const h = enemy.head;
      ctx.beginPath();
      ctx.arc(toX(h.centerX), toY(h.centerZ), toX(h.radius) - toX(0), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = ground;
    ctx.beginPath();
    ctx.moveTo(0, toY(0));
    ctx.lineTo(WIDTH, toY(0));
    ctx.stroke();

    const cx = toX(aimX);
    const cy = toY(aimZ);
    const arm = 8;
    ctx.strokeStyle = crosshair;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.moveTo(cx - arm, cy);
    ctx.lineTo(cx + arm, cy);
    ctx.moveTo(cx, cy - arm);
    ctx.lineTo(cx, cy + arm);
    ctx.stroke();
  };

  useEffect(draw);

  // A different screen density (dragging the window to another monitor) needs a redraw.
  useEffect(() => {
    const query = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    const on = () => draw();
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  });

  const report = (event: PointerEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = VIEW_MIN_X + ((event.clientX - rect.left) / rect.width) * (VIEW_MAX_X - VIEW_MIN_X);
    const z = VIEW_MAX_Z - ((event.clientY - rect.top) / rect.height) * (VIEW_MAX_Z - VIEW_MIN_Z);
    onAimChange(clamp(x, VIEW_MIN_X, VIEW_MAX_X), clamp(z, VIEW_MIN_Z, VIEW_MAX_Z));
  };

  const onKey = (event: KeyboardEvent) => {
    const step = event.shiftKey ? KEY_STEP * 10 : KEY_STEP;
    let x = aimX;
    let z = aimZ;
    if (event.key === "ArrowLeft") x -= step;
    else if (event.key === "ArrowRight") x += step;
    else if (event.key === "ArrowUp") z += step;
    else if (event.key === "ArrowDown") z -= step;
    else return;
    event.preventDefault();
    onAimChange(clamp(x, VIEW_MIN_X, VIEW_MAX_X), clamp(z, VIEW_MIN_Z, VIEW_MAX_Z));
  };

  return (
    <canvas
      ref={canvas}
      class="aim-target"
      width={WIDTH}
      height={HEIGHT}
      tabIndex={0}
      role="img"
      aria-describedby={describedBy}
      style={{ width: `${WIDTH}px`, height: `${HEIGHT}px` }}
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        report(e);
      }}
      onPointerMove={(e) => {
        if (dragging.current) report(e);
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onKeyDown={onKey}
    />
  );
}
