// Port of ui/common/HoldPanel.kt. Pick a kind, tap somewhere off the lane, start the wave.
// On a keyboard the arrow keys move a cursor over the ground and Enter places.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Mono, Overlay, alpha, fitCanvas, useFrames } from "./Overlay";
import { HoldModel, HoldStage, KIND_ENTRIES, Kinds, type Kind } from "./holdModel";
import { holdText, jformat } from "./panelText";
import { freshSeed } from "./seeded";

// Concrete and rust: a fortified position rather than a screen or a range.
const GROUND = "#23262B";
const LANE = "#3A3F47";
const WALL = "#14161A";
const RUST = "#E0762B";
const STEEL = "#B9C2CC";
const WARN = "#E04C4C";
const COOL = "#49B7D9";
const PAPER = "#F2ECE2";

const pad = (n: number, w: number) => String(Math.trunc(n)).padStart(w, "0");

export function HoldPanel(props: { ground: number; onDismiss: () => void }) {
  const model = useMemo(() => new HoldModel(freshSeed(), props.ground), [props.ground]);
  const [chosen, setChosen] = useState<Kind>(Kinds.Quick);
  const [lost, setLost] = useState(false);
  const frame = useFrames(!lost, (dt) => {
    model.step(dt);
    if (model.stage === HoldStage.Lost) setLost(true);
  });

  return (
    <Overlay onDismiss={props.onDismiss} background={WALL}>
      <div class="pane-col pane-grow" style={{ padding: "0 2px" }}>
        <div class="pane-row">
          <div class="pane-col pane-grow">
            <Mono size={11} tint={RUST}>{holdText.bank()}</Mono>
            <Mono size={19} tint={PAPER}>{pad(model.scrap, 5)}</Mono>
          </div>
          <div class="pane-col pane-center">
            <Mono size={11} tint={RUST}>{holdText.round()}</Mono>
            <Mono size={19} tint={PAPER}>{pad(model.wave, 2)}</Mono>
          </div>
          <div class="pane-col pane-grow pane-end">
            <Mono size={11} tint={RUST}>{holdText.line()}</Mono>
            <Mono size={19} tint={model.integrity <= 2 ? WARN : PAPER}>{model.integrity}</Mono>
          </div>
        </div>

        <div class="pane-grow" style={{ padding: "6px 0" }}>
          <Plot model={model} chosen={chosen} frame={frame} />
        </div>

        <div class="pane-row" style={{ flexWrap: "wrap" }}>
          {KIND_ENTRIES.map((kind) => {
            const affordable = model.scrap >= kind.cost;
            const tint = kind === chosen ? RUST : affordable ? PAPER : LANE;
            return (
              <button key={kind.ordinal} class="pane-text-btn" aria-pressed={kind === chosen} onClick={() => setChosen(kind)}>
                <Mono size={12} tint={tint}>{`${holdText.kind(kind.ordinal)} ${kind.cost}`}</Mono>
              </button>
            );
          })}
        </div>

        <div class="pane-row" style={{ justifyContent: "space-between" }}>
          <button class="pane-text-btn" onClick={props.onDismiss}>
            <Mono size={13} tint={STEEL}>{holdText.leave()}</Mono>
          </button>
          {model.stage === HoldStage.Placing && (
            <button class="pane-text-btn" onClick={() => model.advance()}>
              <Mono size={14} tint={RUST}>{holdText.begin()}</Mono>
            </button>
          )}
          {model.stage === HoldStage.Lost && <Mono size={14} tint={WARN}>{jformat(holdText.over(), model.wave)}</Mono>}
        </div>
      </div>
    </Overlay>
  );
}

function Plot(props: { model: HoldModel; chosen: Kind; frame: number }) {
  const { model, chosen, frame } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!fit) return;
    const { ctx, w, h } = fit;
    const min = Math.min(w, h);
    const circle = (x: number, y: number, r: number, fill?: string, stroke?: string, width = 1) => {
      ctx.beginPath();
      ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
      if (fill) (ctx.fillStyle = fill), ctx.fill();
      if (stroke) (ctx.strokeStyle = stroke), (ctx.lineWidth = width), ctx.stroke();
    };
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, w, h);

    // The lane, drawn thick so it plainly is one.
    const lane = model.path;
    ctx.strokeStyle = LANE;
    ctx.lineWidth = min * 0.09;
    ctx.lineCap = "butt";
    for (let i = 0; i < lane.length - 1; i++) {
      ctx.beginPath();
      ctx.moveTo(lane[i][0] * w, lane[i][1] * h);
      ctx.lineTo(lane[i + 1][0] * w, lane[i + 1][1] * h);
      ctx.stroke();
    }
    // Where they come from, and where you cannot let them reach.
    circle(lane[0][0] * w, lane[0][1] * h, min * 0.03, COOL);
    circle(lane[lane.length - 1][0] * w, lane[lane.length - 1][1] * h, min * 0.03, WARN);

    for (const post of model.posts) {
      const cx = post.x * w;
      const cy = post.y * h;
      const tint = post.kind === Kinds.Quick ? RUST : post.kind === Kinds.Heavy ? STEEL : COOL;
      circle(cx, cy, post.kind.reach * min, undefined, alpha(tint, 0.16), 1.5);
      const side = min * 0.028;
      ctx.fillStyle = tint;
      ctx.fillRect(cx - side, cy - side, side * 2, side * 2);
      if (post.flash > 0) circle(cx, cy, side * 1.5, undefined, PAPER, 2);
    }

    for (const mover of model.movers) {
      const cx = mover.x * w;
      const cy = mover.y * h;
      const r = min * (mover.heavy ? 0.028 : 0.018);
      const body = mover.flash > 0 ? PAPER : mover.slowed > 0 ? COOL : mover.heavy ? WARN : STEEL;
      circle(cx, cy, r, body);
      // A bar only while it is hurt, so a full field is not all bars.
      if (mover.health < mover.maxHealth) {
        const width = r * 2.4;
        ctx.fillStyle = WALL;
        ctx.fillRect(cx - width / 2, cy - r * 2, width, r * 0.4);
        ctx.fillStyle = RUST;
        ctx.fillRect(cx - width / 2, cy - r * 2, width * Math.max(0, mover.health / mover.maxHealth), r * 0.4);
      }
    }

    if (cursor) {
      circle(cursor.x * w, cursor.y * h, chosen.reach * min, undefined, alpha(PAPER, 0.5), 1);
      circle(cursor.x * w, cursor.y * h, min * 0.012, PAPER);
    }
  }, [frame, chosen, cursor, model]);

  return (
    <canvas
      ref={canvas}
      class="pane-canvas"
      tabIndex={0}
      aria-label={holdText.kind(chosen.ordinal)}
      onPointerDown={(e) => {
        const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
        model.place(chosen, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      }}
      onFocus={() => setCursor((c) => c ?? { x: 0.5, y: 0.5 })}
      onBlur={() => setCursor(null)}
      onKeyDown={(e) => {
        const c = cursor ?? { x: 0.5, y: 0.5 };
        const by = 0.04;
        const moves: Record<string, [number, number]> = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] };
        if (moves[e.key]) {
          e.preventDefault();
          const [dx, dy] = moves[e.key];
          setCursor({ x: Math.min(Math.max(c.x + dx, 0), 1), y: Math.min(Math.max(c.y + dy, 0), 1) });
        } else if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          model.place(chosen, c.x, c.y);
        }
      }}
    />
  );
}
