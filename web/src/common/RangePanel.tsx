// Port of ui/common/RangePanel.kt. Tap the figures before they drop; blue ones are your own
// side and cost you. On a keyboard the arrow keys move a sight and Space or Enter fires.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Mono, Overlay, Sheet, alpha, fitCanvas, useFrames } from "./Overlay";
import { jformat, rangeText } from "./panelText";
import { RangeModel, RangeStage, SHAPES, type Preset } from "./rangeModel";
import { RangeSounds } from "./rangeSounds";
import { freshSeed } from "./seeded";

// Daylight rather than the phosphor screen the other panel uses.
const SKY_TOP = "#2C6EA8";
const SKY_LOW = "#8FC5E8";
const GRASS = "#3F7A34";
const BOARD = "#2A2E38";
const TARGET = "#1D2029";
const TARGET_EDGE = "#E8A33D";
const FRIEND = "#2F6FBF";
const HIT = "#FFF3C4";
const INK = "#10131A";

const pad = (n: number, w: number) => String(Math.trunc(n)).padStart(w, "0");

export function RangePanel(props: { preset: Preset; onDismiss: () => void }) {
  const model = useMemo(() => new RangeModel(freshSeed(), props.preset), [props.preset]);
  const sounds = useMemo(() => new RangeSounds(), []);
  useEffect(() => () => sounds.release(), [sounds]);

  const [over, setOver] = useState(false);
  const [splash, setSplash] = useState<{ x: number; y: number } | null>(null);
  const frame = useFrames(!over, (dt) => {
    model.step(dt);
    if (model.stage === RangeStage.Finished) setOver(true);
  });

  const shoot = (x: number, y: number) => {
    const hit = model.shoot(x, y);
    setSplash(hit === null ? { x, y } : null);
    if (hit === null) sounds.miss();
    else if (hit.friendly) sounds.wrong();
    else sounds.hit();
  };

  return (
    <Overlay onDismiss={props.onDismiss} background={INK}>
      <div class="pane-col pane-grow">
        <div class="pane-row">
          <div class="pane-col pane-grow">
            <Mono size={11} tint={TARGET_EDGE}>{rangeText.score()}</Mono>
            <Mono size={20} tint={HIT}>{pad(model.score, 7)}</Mono>
          </div>
          <div class="pane-col pane-center">
            <Mono size={11} tint={TARGET_EDGE}>{rangeText.streak()}</Mono>
            <Mono size={18} tint={model.multiplier > 1 ? TARGET_EDGE : HIT}>
              {model.multiplier > 1 ? `${model.streak}  x${model.multiplier}` : `${model.streak}`}
            </Mono>
          </div>
          <div class="pane-col pane-grow pane-end">
            <Mono size={11} tint={TARGET_EDGE}>{rangeText.time()}</Mono>
            <Mono size={20} tint={HIT}>{pad(model.remaining, 2)}</Mono>
          </div>
        </div>
        <div class="pane-grow" style={{ paddingTop: "6px" }}>
          <Range model={model} frame={frame} splash={splash} onShoot={shoot} />
        </div>
      </div>
      {over && <Ledger model={model} onDone={props.onDismiss} />}
    </Overlay>
  );
}

function Range(props: { model: RangeModel; frame: number; splash: { x: number; y: number } | null; onShoot: (x: number, y: number) => void }) {
  const { model, frame, splash } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [sight, setSight] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!fit) return;
    const { ctx, w, h } = fit;
    const rect = (c: string, x: number, y: number, rw: number, rh: number) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, rw, rh);
    };
    // Sky, ground, and a row of boards that changes as the round moves on. Scenery only.
    rect(SKY_TOP, 0, 0, w, h);
    rect(SKY_LOW, 0, h * 0.3, w, h * 0.55);
    rect(GRASS, 0, h * 0.85, w, h * 0.15);
    const stand = model.stand;
    for (let i = 0; i < 7; i++) {
      const bw = w / 9;
      const bh = h * (0.1 + ((i + stand) % 4) * 0.045);
      rect(alpha(BOARD, 0.35), w * 0.04 + i * (w * 0.13), h * 0.85 - bh, bw, bh);
    }

    for (const mark of model.marks) {
      const cx = mark.x * w;
      const cy = mark.y * h;
      const r = mark.radius * Math.min(w, h) * 1.6;
      const rising = Math.min(Math.max(mark.age / 0.18, 0), 1);
      const body = mark.struck ? HIT : mark.friendly ? FRIEND : TARGET;
      const edge = mark.friendly ? HIT : TARGET_EDGE;
      // Rising out of the boards rather than blinking in, so the eye can follow it.
      figure(ctx, cx, cy + (1 - rising) * r, r, mark.shape, body, edge, mark.struck);
    }

    if (splash) {
      ctx.strokeStyle = alpha(HIT, 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(splash.x * w, splash.y * h, Math.min(w, h) * 0.02, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (sight) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2;
      const s = Math.min(w, h) * 0.03;
      ctx.beginPath();
      ctx.moveTo(sight.x * w - s, sight.y * h);
      ctx.lineTo(sight.x * w + s, sight.y * h);
      ctx.moveTo(sight.x * w, sight.y * h - s);
      ctx.lineTo(sight.x * w, sight.y * h + s);
      ctx.stroke();
    }
  }, [frame, splash, sight, model]);

  return (
    <canvas
      ref={canvas}
      class="pane-canvas"
      tabIndex={0}
      aria-label={rangeText.score()}
      onPointerDown={(e) => {
        const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
        props.onShoot((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      }}
      onFocus={() => setSight((s) => s ?? { x: 0.5, y: 0.5 })}
      onBlur={() => setSight(null)}
      onKeyDown={(e) => {
        const s = sight ?? { x: 0.5, y: 0.5 };
        const by = 0.03;
        const moves: Record<string, [number, number]> = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] };
        if (moves[e.key]) {
          e.preventDefault();
          const [dx, dy] = moves[e.key];
          setSight({ x: Math.min(Math.max(s.x + dx, 0), 1), y: Math.min(Math.max(s.y + dy, 0), 1) });
        } else if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          props.onShoot(s.x, s.y);
        }
      }}
    />
  );
}

/** One figure, built from primitives: six outlines told apart by the shape on top. */
function figure(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, shape: number, body: string, edge: string, struck: boolean): void {
  const circle = (x: number, y: number, radius: number, fill: string | null, stroke?: string, width = 3) => {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) (ctx.fillStyle = fill), ctx.fill();
    if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = width), ctx.stroke();
  };
  const rect = (c: string, x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  };
  rect(body, cx - r * 0.8, cy, r * 1.6, r * 1.1);
  circle(cx, cy - r * 0.25, r * 0.52, body);
  switch (shape % SHAPES) {
    case 0: rect(edge, cx - r * 0.55, cy - r * 0.36, r * 1.1, r * 0.17); break;
    case 1: rect(edge, cx - r * 0.85, cy - r * 0.62, r * 1.7, r * 0.14); break;
    case 2: circle(cx + r * 0.22, cy - r * 0.3, r * 0.18, edge); break;
    case 3: rect(edge, cx - r * 0.1, cy - r * 1.05, r * 0.2, r * 0.45); break;
    case 4: rect(edge, cx - r * 0.62, cy - r * 0.95, r * 0.2, r * 0.4); break;
    default: circle(cx, cy - r * 0.25, r * 0.5, null, edge, 3);
  }
  if (struck) circle(cx, cy, r * 1.1, null, alpha(HIT, 0.6), 4);
}

const STORE = "range";

function Ledger(props: { model: RangeModel; onDone: () => void }) {
  const { model } = props;
  const key = `${STORE}.best_${model.preset.name}`;
  const previous = useMemo(() => {
    try {
      return Number.parseInt(localStorage.getItem(key) ?? "0", 10) || 0;
    } catch {
      return 0;
    }
  }, [key]);
  const beaten = model.score > previous;
  useEffect(() => {
    if (!beaten) return;
    try {
      localStorage.setItem(key, String(model.score));
    } catch {
      // Not kept.
    }
  }, []);

  const ink = "var(--text)";
  return (
    <Sheet
      onDismiss={props.onDone}
      title={<Mono size={18} tint={ink}>{rangeText.over()}</Mono>}
      actions={<button data-autofocus onClick={props.onDone}><Mono size={14} tint={TARGET_EDGE}>{rangeText.done()}</Mono></button>}
    >
      <Mono size={14} tint={ink}>{jformat(rangeText.scoreLine(), model.score)}</Mono>
      <Mono size={13} tint={ink}>{jformat(rangeText.streakLine(), model.best)}</Mono>
      <Mono size={13} tint={ink}>{jformat(rangeText.missedLine(), model.missed)}</Mono>
      <Mono size={13} tint={beaten ? TARGET_EDGE : ink}>
        {beaten ? rangeText.improved() : jformat(rangeText.previousLine(), previous)}
      </Mono>
    </Sheet>
  );
}
