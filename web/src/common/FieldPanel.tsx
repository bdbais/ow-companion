// Port of ui/common/FieldPanel.kt. Touch controls as on Android (three triggers and a stick);
// on a keyboard: arrows or WASD move, Space holds the first trigger, X the second, C the
// third.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { Mono, Overlay, Sheet, alpha, fitCanvas, useFrames } from "./Overlay";
import { type FieldArt, loadFieldArt } from "./fieldArt";
import { FIELD_H, FieldModel, Form, Stage, Trace, controls } from "./fieldModel";
import { freshSeed } from "./seeded";

// A green phosphor screen: almost monochrome, white kept for what must be read instantly.
const BACKDROP = "#04120A";
const SCREEN = "#071E10";
const FRAME = "#6BFF57";
const GRID = "#11351D";
const OWN_TINT = "#8CFF6B";
const OWN_TRIM = "#39C6FF";
const MARKER_TINT = "#3FBF4A";
const HEAVY_TINT = "#B6FF6B";
const PRIMARY_TINT = "#39C6FF";
const SECONDARY_TINT = "#FFFFFF";
const INCOMING_TINT = "#2BE07A";
const TEXT_TINT = "#8CFF7A";
const LIVES = "#FF3B30";
const ACCENT = "#FF3EA5";

const pad = (n: number, w: number) => String(Math.trunc(n)).padStart(w, "0");

function useLandscape(): boolean {
  const read = () => typeof window !== "undefined" && window.innerWidth > window.innerHeight;
  const [wide, setWide] = useState(read);
  useEffect(() => {
    const on = () => setWide(read());
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  return wide;
}

interface Input {
  dx: number;
  dy: number;
  primary: boolean;
  secondary: boolean;
  charging: boolean;
}

export function FieldPanel(props: { onDismiss: () => void }) {
  const model = useMemo(() => new FieldModel(freshSeed()), []);
  const input = useRef<Input>({ dx: 0, dy: 0, primary: false, secondary: false, charging: false });
  const keys = useRef(new Set<string>());
  const [entering, setEntering] = useState(false);
  const [art, setArt] = useState<FieldArt | null>(null);
  const wide = useLandscape();

  useEffect(() => {
    let live = true;
    loadFieldArt().then((a) => live && setArt(a));
    return () => {
      live = false;
    };
  }, []);

  const frame = useFrames(!entering, (dt) => {
    const k = keys.current;
    const kx = (k.has("right") ? 1 : 0) - (k.has("left") ? 1 : 0);
    const ky = (k.has("down") ? 1 : 0) - (k.has("up") ? 1 : 0);
    const held = input.current;
    const moving = kx !== 0 || ky !== 0;
    model.step(
      controls({
        dx: moving ? kx : held.dx,
        dy: moving ? ky : held.dy,
        primary: held.primary || k.has("fire"),
        secondary: held.secondary,
        charge: held.charging,
      }),
      dt,
    );
    // One-shot buttons: holding them down must not fire every frame.
    held.secondary = false;
    held.charging = false;
    if (model.stage === Stage.Finished) setEntering(true);
  });

  useEffect(() => {
    const map: Record<string, string> = {
      ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
      ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "fire",
    };
    const down = (e: KeyboardEvent) => {
      if (entering) return;
      const name = map[e.code];
      if (name) {
        e.preventDefault();
        keys.current.add(name);
      } else if (e.code === "KeyX") input.current.secondary = true;
      else if (e.code === "KeyC") input.current.charging = true;
    };
    const up = (e: KeyboardEvent) => {
      const name = map[e.code];
      if (name) keys.current.delete(name);
    };
    const blur = () => keys.current.clear();
    addEventListener("keydown", down);
    addEventListener("keyup", up);
    addEventListener("blur", blur);
    return () => {
      removeEventListener("keydown", down);
      removeEventListener("keyup", up);
      removeEventListener("blur", blur);
    };
  }, [entering]);

  const move = (x: number, y: number) => {
    input.current.dx = x;
    input.current.dy = y;
  };
  const triggers = (
    <Triggers
      model={model}
      onPrimary={(on) => (input.current.primary = on)}
      onSecondary={() => (input.current.secondary = true)}
      onCharge={() => (input.current.charging = true)}
    />
  );

  return (
    <Overlay onDismiss={props.onDismiss} background={BACKDROP}>
      {wide ? (
        // Wide: the controls flank the screen, the way a cabinet is laid out.
        <div class="pane-row pane-grow pane-cabinet-wide" style={{ gap: "8px" }}>
          <div class="pane-col" style={{ flex: "0.24 1 0", gap: "8px" }}>{triggers}</div>
          <div class="pane-col" style={{ flex: "0.52 1 0", height: "100%" }}>
            <Readout model={model} />
            <div class="pane-grow" style={{ padding: "4px 0" }}>
              <Playfield model={model} frame={frame} art={art} />
            </div>
          </div>
          <div style={{ flex: "0.24 1 0", display: "grid", placeItems: "center" }}>
            <Stick onMove={move} />
          </div>
        </div>
      ) : (
        <div class="pane-col pane-grow">
          <Readout model={model} />
          <div class="pane-grow" style={{ padding: "6px 0" }}>
            <Playfield model={model} frame={frame} art={art} />
          </div>
          <div class="pane-pad">
            <div class="pane-col" style={{ gap: "6px" }}>{triggers}</div>
            <div class="pane-stick-box">
              <Stick onMove={move} />
            </div>
          </div>
        </div>
      )}
      {entering && <Ledger score={model.tally} tier={model.tier} onDone={props.onDismiss} />}
    </Overlay>
  );
}

function Readout(props: { model: FieldModel }) {
  const { model } = props;
  let middle = null;
  if (model.form === Form.Ejecting) middle = <Mono size={16} tint={LIVES}>EJECT!</Mono>;
  else if (model.form === Form.Pilot) middle = <Mono size={12} tint={ACCENT}>ON FOOT</Mono>;
  else if (model.heavyLabel) middle = <Mono size={12} tint={ACCENT}>{model.heavyLabel}</Mono>;
  return (
    <div class="pane-row">
      <div class="pane-col pane-grow">
        <Mono size={11} tint={TEXT_TINT}>SCORE</Mono>
        <Mono size={20} tint={TEXT_TINT}>{pad(model.tally, 7)}</Mono>
        {/* Red against the green, the one thing on the cabinet that is not. */}
        <div class="pane-row" style={{ gap: "3px", marginTop: "2px" }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={{ width: "9px", height: "9px", background: i < model.lives ? LIVES : alpha(LIVES, 0.18) }} />
          ))}
          {Array.from({ length: model.maxIntegrity }, (_, i) => (
            <span key={"i" + i} style={{ width: "4px", height: "9px", background: i < model.integrity ? FRAME : alpha(FRAME, 0.15) }} />
          ))}
        </div>
      </div>
      {middle && <div style={{ padding: "0 6px" }}>{middle}</div>}
      <div class="pane-col pane-end">
        <Mono size={11} tint={TEXT_TINT}>LEVEL</Mono>
        <Mono size={20} tint={TEXT_TINT}>{pad(model.tier, 2)}</Mono>
      </div>
    </div>
  );
}

/** Draws a named piece centred on a point, at a height in pixels; width keeps proportion. */
function piece(ctx: CanvasRenderingContext2D, art: FieldArt | null, name: string, cx: number, cy: number, height: number, a = 1): void {
  const box = art?.get(name);
  if (!art || !box) return;
  const width = (height * box.width) / box.height;
  ctx.globalAlpha = Math.max(0, Math.min(1, a));
  ctx.drawImage(
    art.sheet,
    box.x, box.y, box.width, box.height,
    Math.round(cx - width / 2), Math.round(cy - height / 2),
    Math.max(1, Math.round(width)), Math.max(1, Math.round(height)),
  );
  ctx.globalAlpha = 1;
}

function Playfield(props: { model: FieldModel; frame: number; art: FieldArt | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { model, frame, art } = props;

  useEffect(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!fit || fit.w === 0 || fit.h === 0) return;
    const { ctx, w: cw, h: ch } = fit;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cw, ch);

    // Height sets the pace, so the width follows whatever space there actually is.
    model.reshape(Math.min(Math.max((FIELD_H * cw) / ch, 60), 320), FIELD_H);
    const width = model.width;
    const height = model.height;
    const scale = Math.min(cw / width, ch / height);
    const ox = (cw - width * scale) / 2;
    const oy = (ch - height * scale) / 2;
    const px = (x: number) => ox + x * scale;
    const py = (y: number) => oy + y * scale;
    const rect = (color: string, x: number, y: number, w: number, h: number) => {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
    };

    rect(SCREEN, px(0), py(0), width * scale, height * scale);
    ctx.strokeStyle = alpha(FRAME, 0.3);
    ctx.lineWidth = scale * 3.2;
    ctx.strokeRect(px(0), py(0), width * scale, height * scale);
    ctx.strokeStyle = FRAME;
    ctx.lineWidth = scale * 0.9;
    ctx.strokeRect(px(0), py(0), width * scale, height * scale);
    // A scrolling starfield, cheap enough to compute rather than store.
    for (let row = 0; row <= 24; row++) {
      const y = (row * 7 + ((frame * 0.9) % 7)) % height;
      rect(GRID, px((row * 37) % width), py(y), scale, scale);
    }

    // Everything that moves is clipped to the screen, as in a cabinet.
    ctx.save();
    ctx.beginPath();
    ctx.rect(px(0), py(0), width * scale, height * scale);
    ctx.clip();

    for (const ripple of model.ripples) {
      const grow = Math.min(Math.max(ripple.age / 0.45, 0), 1);
      const fade = 1 - grow;
      const name = ripple.radius > 6 ? "blast" : "burst";
      piece(ctx, art, name, px(ripple.x), py(ripple.y), ripple.radius * scale * (1.4 + grow), fade);
      if (!art) {
        ctx.fillStyle = `rgba(223, 255, 194, ${fade})`;
        ctx.beginPath();
        ctx.arc(px(ripple.x), py(ripple.y), Math.max(0, ripple.radius * grow * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    for (const marker of model.markers) {
      const tint = marker.heavy ? HEAVY_TINT : MARKER_TINT;
      const shade = marker.flash > 0 ? "#FFFFFF" : tint;
      const side = marker.radius * scale;
      // The heavy is always the same machine; the lesser ones alternate by where they entered.
      const name = marker.heavy ? "boss" : Math.trunc(marker.x) % 2 === 0 ? "drone" : "fighter";
      const drawn = marker.heavy ? side * 2.6 : side * 3.6;
      if (art) {
        piece(ctx, art, name, px(marker.x), py(marker.y), drawn);
        if (marker.flash > 0) piece(ctx, art, name, px(marker.x), py(marker.y), drawn, 0.75);
      } else {
        rect(shade, px(marker.x) - side, py(marker.y) - side * 0.7, side * 2, side * 1.4);
      }
      if (marker.heavy) {
        const bar = side * 2;
        rect("#12401F", px(marker.x) - side, py(marker.y) - side * 1.5, bar, scale * 1.6);
        rect("#FFFFFF", px(marker.x) - side, py(marker.y) - side * 1.5, (bar * marker.health) / marker.maxHealth, scale * 1.6);
      }
    }

    for (const mote of model.motes) {
      const tint = mote.kind === Trace.Primary ? PRIMARY_TINT : mote.kind === Trace.Secondary ? SECONDARY_TINT : INCOMING_TINT;
      rect(tint, px(mote.x) - mote.radius * scale, py(mote.y) - mote.radius * scale * 1.6, mote.radius * 2 * scale, mote.radius * 3.2 * scale);
    }

    if (!model.flickering()) {
      const x = px(model.ownX);
      const y = py(model.ownY);
      if (art) {
        if (model.form === Form.Pilot) piece(ctx, art, "flier", x, y, scale * 9);
        else if (model.form === Form.Ejecting) piece(ctx, art, "eject_2", x, y, scale * 14);
        else piece(ctx, art, "ship", x, y, scale * 12);
      } else if (model.form === Form.Pilot) {
        const u = scale * 0.9;
        rect(OWN_TINT, x - u, y - u * 1.5, u * 2, u * 3);
        rect(OWN_TRIM, x - u * 0.5, y - u * 2.5, u, u);
        rect(ACCENT, x - u * 3, y - u, u * 1.6, u * 0.7);
        rect(ACCENT, x + u * 1.4, y - u, u * 1.6, u * 0.7);
      } else {
        const u = scale * 1.4;
        rect(OWN_TINT, x - u * 3, y - u, u * 6, u * 3);
        rect(OWN_TRIM, x - u, y - u * 3, u * 2, u * 2);
        rect(OWN_TINT, x - u * 4.5, y - u * 0.5, u * 1.5, u * 3);
        rect(OWN_TINT, x + u * 3, y - u * 0.5, u * 1.5, u * 3);
      }
    }
    ctx.restore();
  }, [frame, art, model]);

  return <canvas ref={canvas} class="pane-canvas" aria-hidden="true" />;
}

/** Three buttons, always to the left; the stick is always to the right. */
function Triggers(props: { model: FieldModel; onPrimary: (on: boolean) => void; onSecondary: () => void; onCharge: () => void }) {
  const { model } = props;
  const pilot = model.form === Form.Pilot;
  return (
    <>
      <HoldButton label="FIRE" tint={FRAME} onPress={props.onPrimary} />
      <TapButton label={pilot ? "PISTOL ONLY" : "MISSILES"} tint="#C9FFB0" ready={pilot ? 0 : model.secondaryReady} onTap={props.onSecondary} />
      {model.form === Form.Ejecting ? (
        <TapButton label="SELF-DESTRUCT" tint={LIVES} ready={1} onTap={props.onCharge} />
      ) : pilot ? (
        <TapButton label="CALL MECH" tint="#FFFFFF" ready={model.charge} onTap={props.onCharge} />
      ) : (
        <TapButton label="ULTIMATE" tint="#FFFFFF" ready={model.charge} onTap={props.onCharge} />
      )}
    </>
  );
}

function HoldButton(props: { label: string; tint: string; onPress: (on: boolean) => void }) {
  const release = () => props.onPress(false);
  return (
    <button
      class="pane-trigger"
      style={{ background: alpha(props.tint, 0.18) }}
      onPointerDown={(e) => {
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        props.onPress(true);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), props.onPress(true))}
      onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && props.onPress(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      <Mono size={14} tint={props.tint}>{props.label}</Mono>
    </button>
  );
}

function TapButton(props: { label: string; tint: string; ready: number; onTap: () => void }) {
  const armed = props.ready >= 1;
  return (
    <button
      class="pane-trigger"
      aria-disabled={!armed}
      style={{ background: alpha(props.tint, armed ? 0.28 : 0.08) }}
      onPointerDown={(e) => {
        e.preventDefault();
        if (armed) props.onTap();
      }}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), armed && props.onTap())}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span class="pane-fill" style={{ width: `${Math.min(Math.max(props.ready, 0), 1) * 100}%`, background: alpha(props.tint, 0.22) }} />
      <Mono size={13} tint={armed ? props.tint : alpha(props.tint, 0.5)}>{props.label}</Mono>
    </button>
  );
}

/** A four-way stick: the offset from the centre gives the direction. */
function Stick(props: { onMove: (x: number, y: number) => void }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<number | null>(null);

  const at = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const k = { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
    setKnob(k);
    props.onMove(k.x, k.y);
  };
  const end = () => {
    active.current = null;
    setKnob({ x: 0, y: 0 });
    props.onMove(0, 0);
  };

  useEffect(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!fit) return;
    const { ctx, w, h } = fit;
    ctx.clearRect(0, 0, w, h);
    const min = Math.min(w, h);
    const reach = min * 0.28;
    const length = Math.max(Math.hypot(knob.x, knob.y), 1);
    const c = length > reach ? { x: (knob.x / length) * reach, y: (knob.y / length) * reach } : knob;
    ctx.fillStyle = "#1C5A2E";
    ctx.beginPath();
    ctx.arc(w / 2 + c.x, h / 2 + c.y, min * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2E8B45";
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.beginPath();
      ctx.arc(w / 2 + dx * reach * 1.5, h / 2 + dy * reach * 1.5, min * 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [knob]);

  return (
    <div
      ref={box}
      class="pane-stick"
      style={{ background: "#0C2A16" }}
      onPointerDown={(e) => {
        active.current = e.pointerId;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        at(e);
      }}
      onPointerMove={(e) => active.current === e.pointerId && at(e)}
      onPointerUp={end}
      onPointerCancel={end}
    >
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}

// --- the three-letter table, kept in local storage --------------------------------------

export interface TableRow {
  name: string;
  score: number;
  tier: number;
}

const STORE_KEY = "field.table";

export function parseTable(text: string): TableRow[] {
  return text
    .split("|")
    .filter((it) => it.trim() !== "")
    .flatMap((entry) => {
      const parts = entry.split(",");
      if (parts.length !== 3) return [];
      const score = Number.parseInt(parts[1], 10);
      if (!Number.isFinite(score)) return [];
      const tier = Number.parseInt(parts[2], 10);
      return [{ name: parts[0], score, tier: Number.isFinite(tier) ? tier : 1 }];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

export function readTable(): TableRow[] {
  try {
    return parseTable(localStorage.getItem(STORE_KEY) ?? "");
  } catch {
    return [];
  }
}

export function writeTable(name: string, score: number, tier: number): void {
  const rows = [...readTable(), { name, score, tier }].sort((a, b) => b.score - a.score).slice(0, 8);
  try {
    localStorage.setItem(STORE_KEY, rows.map((r) => `${r.name},${r.score},${r.tier}`).join("|"));
  } catch {
    // Not kept.
  }
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ";

export function shift(text: string, index: number, by: number): string {
  const at = Math.max(LETTERS.indexOf(text[index]), 0);
  const next = (((at + by) % LETTERS.length) + LETTERS.length) % LETTERS.length;
  return text.substring(0, index) + LETTERS[next] + text.substring(index + 1);
}

function Ledger(props: { score: number; tier: number; onDone: () => void }) {
  const [initials, setInitials] = useState("AAA");
  const [slot, setSlot] = useState(0);
  const [saved, setSaved] = useState(false);
  const table = useMemo(() => readTable(), [saved]);
  const ink = "var(--text)";

  return (
    <Sheet
      onDismiss={props.onDone}
      title={<Mono size={18} tint={FRAME}>GAME OVER</Mono>}
      actions={
        <button
          data-autofocus
          onClick={() => {
            if (!saved) {
              writeTable(initials, props.score, props.tier);
              setSaved(true);
            } else props.onDone();
          }}
        >
          {saved ? "Done" : "Enter"}
        </button>
      }
    >
      <Mono size={14} tint={ink}>SCORE  {pad(props.score, 7)}</Mono>
      <div style={{ marginBottom: "10px" }}>
        <Mono size={14} tint={ink}>LEVEL  {pad(props.tier, 2)}</Mono>
      </div>
      {!saved ? (
        <>
          <Mono size={12} tint={ink}>ENTER YOUR INITIALS</Mono>
          <div
            class="pane-row"
            style={{ gap: "10px", marginTop: "6px" }}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp") (e.preventDefault(), setInitials(shift(initials, slot, 1)));
              else if (e.key === "ArrowDown") (e.preventDefault(), setInitials(shift(initials, slot, -1)));
              else if (/^[a-z0-9 ]$/i.test(e.key)) {
                const at = LETTERS.indexOf(e.key.toUpperCase());
                if (at >= 0) {
                  setInitials(initials.substring(0, slot) + LETTERS[at] + initials.substring(slot + 1));
                  setSlot((slot + 1) % 3);
                }
              }
            }}
          >
            {[0, 1, 2].map((i) => (
              <button key={i} class="pane-slot" style={{ background: i === slot ? "#1C5A2E" : "#0C2A16" }} onClick={() => setSlot(i)}>
                <Mono size={22} tint={TEXT_TINT}>{initials[i]}</Mono>
              </button>
            ))}
          </div>
          <div class="pane-row" style={{ marginTop: "8px", gap: "8px" }}>
            <button class="pane-text-btn" onClick={() => setInitials(shift(initials, slot, -1))}><Mono size={18} tint={ink}>{"<"}</Mono></button>
            <button class="pane-text-btn" onClick={() => setInitials(shift(initials, slot, 1))}><Mono size={18} tint={ink}>{">"}</Mono></button>
            <button class="pane-text-btn" onClick={() => setSlot((slot + 1) % 3)}><Mono size={14} tint={ink}>NEXT</Mono></button>
          </div>
        </>
      ) : (
        <>
          <Mono size={13} tint={FRAME}>HIGH SCORES</Mono>
          {table.map((row, i) => (
            <div key={i} style={{ marginTop: "2px" }}>
              <Mono size={14} tint={ink}>{`${i + 1} ${row.name} ${pad(row.score, 7)}  L${pad(row.tier, 2)}`}</Mono>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}
