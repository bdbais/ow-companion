// Port of ui/common/Vault.kt: a combination dial. Nine letters around a ring and a
// three-armed index that turns one notch at a time; the bolt draws back when the arms read
// the right letters. Stepped rather than dragged: two buttons (or the arrow keys).
import { useEffect, useRef, useState } from "preact/hooks";
import { Overlay, alpha, fitCanvas } from "./Overlay";
import { ARMS, PALE_ARM, face, opens, reading, step } from "./vaultLetters";

const PLATE = "#20242B";
const PLATE_DEEP = "#14171C";
const BRUSHED = "#8E99A6";
const BRIGHT = "#D7DEE6";
const WARM = "#E0762B";
const PALE_METAL = "#F4F1EA";
const GLOW = "#49D9A8";
const MONO = "ui-monospace, Menlo, Consolas, monospace";

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function Vault(props: { letters: string[]; onOpen: () => void; onDismiss: () => void }) {
  const { letters } = props;
  const [notch, setNotch] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const open = opens(letters, notch);
  const turn = (by: number) => setNotch((n) => step(n, by, letters.length));

  useEffect(() => {
    const draw = () => {
      const el = canvas.current;
      const fit = el && fitCanvas(el);
      if (!fit) return;
      const { ctx, w, h } = fit;
      ctx.clearRect(0, 0, w, h);
      const mx = w / 2;
      const my = h / 2;
      const r = Math.min(w, h) * 0.42 / 1.22;
      const circle = (x: number, y: number, radius: number, fill?: string, stroke?: string, width = 0) => {
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        if (fill) {
          ctx.fillStyle = fill;
          ctx.fill();
        }
        if (stroke) {
          ctx.strokeStyle = stroke;
          ctx.lineWidth = width;
          ctx.stroke();
        }
      };
      const line = (x1: number, y1: number, x2: number, y2: number, color: string, width: number) => {
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke();
      };

      // The door: a plate, a bezel, and bolt heads around the frame.
      circle(mx, my, r * 1.22, PLATE);
      circle(mx, my, r * 1.22, undefined, alpha(BRUSHED, 0.55), r * 0.05);
      circle(mx, my, r * 1.05, PLATE_DEEP);
      for (let i = 0; i < 8; i++) {
        const at = i * ((2 * Math.PI) / 8) + 0.39;
        circle(mx + Math.cos(at) * r * 1.15, my + Math.sin(at) * r * 1.15, r * 0.035, alpha(BRUSHED, 0.5));
      }
      // Knurling on the rim, so it reads as something meant to be turned.
      for (let i = 0; i < 72; i++) {
        const at = i * ((2 * Math.PI) / 72);
        line(mx + Math.cos(at) * r * 0.98, my + Math.sin(at) * r * 0.98, mx + Math.cos(at) * r * 1.04, my + Math.sin(at) * r * 1.04, alpha(BRUSHED, 0.35), 2);
      }
      // The letters, one per notch, upright.
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${r * 0.16 * 1.3}px ${MONO}`;
      letters.forEach((letter, index) => {
        const at = index * ((2 * Math.PI) / letters.length) - Math.PI / 2;
        const lit = ARMS.some((it) => mod(notch + it, letters.length) === index);
        ctx.fillStyle = lit ? PALE_METAL : BRUSHED;
        ctx.fillText(letter, mx + Math.cos(at) * r * 0.8, my + Math.sin(at) * r * 0.8);
      });
      // The index: three arms out of the hub, two warm and one pale.
      ctx.lineCap = "butt";
      ARMS.forEach((offset, which) => {
        const slot = mod(notch + offset, letters.length);
        const at = slot * ((2 * Math.PI) / letters.length) - Math.PI / 2;
        line(mx, my, mx + Math.cos(at) * r * 0.62, my + Math.sin(at) * r * 0.62, which === PALE_ARM ? PALE_METAL : WARM, r * 0.075);
      });
      // The hub, which becomes the handle once the bolt is back.
      circle(mx, my, r * 0.2, open ? GLOW : PLATE);
      circle(mx, my, r * 0.2, undefined, open ? GLOW : BRUSHED, r * 0.03);
      if (open) circle(mx, my, r * 0.34, alpha(GLOW, 0.22));
    };
    draw();
    addEventListener("resize", draw);
    return () => removeEventListener("resize", draw);
  }, [notch, letters, open]);

  const words = face();

  return (
    <Overlay onDismiss={props.onDismiss} background={PLATE_DEEP}>
      <div class="pane-col pane-door pane-grow">
        <canvas
          ref={canvas}
          tabIndex={0}
          aria-label={reading(letters, notch).join(" ")}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
              e.preventDefault();
              turn(-1);
            } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
              e.preventDefault();
              turn(1);
            } else if (e.key === "Enter" && open) props.onOpen();
          }}
        />
        <div class="pane-row" style={{ width: "100%", justifyContent: "space-evenly", marginTop: "18px" }}>
          <button class="pane-knob" style={{ background: PLATE, color: BRIGHT }} onClick={() => turn(-1)} aria-label="<">
            {"<"}
          </button>
          <span class="pane-mono" style={{ fontSize: "26px", color: BRIGHT }}>
            {reading(letters, notch).join("  ")}
          </span>
          <button class="pane-knob" style={{ background: PLATE, color: BRIGHT }} onClick={() => turn(1)} aria-label=">">
            {">"}
          </button>
        </div>
        {open && (
          <button
            class="pane-knob pane-mono"
            style={{ background: GLOW, color: PLATE_DEEP, marginTop: "20px", fontSize: "16px", padding: "0 22px" }}
            onClick={props.onOpen}
          >
            {words[0]}
          </button>
        )}
        <button class="pane-text-btn pane-mono" style={{ color: BRUSHED, marginTop: "6px", fontSize: "14px" }} onClick={props.onDismiss}>
          {words[1]}
        </button>
      </div>
    </Overlay>
  );
}
