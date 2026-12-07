// Port of ui/common/SegmentPanel.kt: nine pieces to fill before the clock runs out; filling
// them all opens the next panel. Pieces are buttons as well as a drawing, so they can be
// reached with Tab.
import { useEffect, useRef, useState } from "preact/hooks";
import { FieldPanel } from "./FieldPanel";
import { Sheet, fitCanvas } from "./Overlay";
import { HUB, HUB_R, INNER, LIMIT_SECONDS, OUTER, PIECES, SEGMENTS, TINTS, pieceAt } from "./segment";
import "./panels.css";

type Step = "Filling" | "Complete" | "Expired";

export function SegmentPanel(props: { onDismiss: () => void }) {
  const [filled, setFilled] = useState<(string | null)[]>(() => new Array(PIECES).fill(null));
  const [step, setStep] = useState<Step>("Filling");
  const [remaining, setRemaining] = useState(LIMIT_SECONDS);

  useEffect(() => {
    if (step !== "Filling") return;
    const timer = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          setStep("Expired");
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [step]);

  if (step === "Complete") return <FieldPanel onDismiss={props.onDismiss} />;

  const fill = (piece: number) => {
    if (step !== "Filling") return;
    // Read the latest pieces, not this render's, so quick taps all count.
    setFilled((current) => {
      if (current[piece] !== null) return current;
      const next = [...current];
      next[piece] = TINTS[piece % TINTS.length];
      if (next.every((it) => it !== null)) setStep("Complete");
      return next;
    });
  };

  return (
    <Sheet
      onDismiss={props.onDismiss}
      title="채워 넣기"
      actions={
        <>
          {step === "Expired" && (
            <button
              onClick={() => {
                setFilled(new Array(PIECES).fill(null));
                setRemaining(LIMIT_SECONDS);
                setStep("Filling");
              }}
            >
              다시
            </button>
          )}
          <button onClick={props.onDismiss}>닫기</button>
        </>
      }
    >
      <p class="small subtle">
        {step === "Expired" ? "시간이 지났습니다. 조각은 그대로 있습니다." : `${LIMIT_SECONDS}초 안에 아홉 조각을 모두 누르세요.`}
      </p>
      <div class="pane-row" style={{ marginTop: "8px", gap: "8px" }}>
        <div class="pane-progress" role="progressbar" aria-valuemin={0} aria-valuemax={LIMIT_SECONDS} aria-valuenow={remaining}>
          <div style={{ width: `${(remaining / LIMIT_SECONDS) * 100}%` }} />
        </div>
        <span style={{ fontWeight: 600 }}>{remaining}</span>
      </div>
      <Wheel filled={filled} enabled={step === "Filling"} onFill={fill} />
    </Sheet>
  );
}

function Wheel(props: { filled: (string | null)[]; enabled: boolean; onFill: (piece: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { filled } = props;

  useEffect(() => {
    const el = canvas.current;
    const fit = el && fitCanvas(el);
    if (!fit) return;
    const { ctx, w, h } = fit;
    ctx.clearRect(0, 0, w, h);
    const outline = getComputedStyle(el).getPropertyValue("--steel").trim() || "#9BA7B8";
    const side = Math.min(w, h);
    const mx = side / 2;
    const band = side * (OUTER - INNER);
    const radius = side * INNER + band / 2;
    const stepAngle = 360 / SEGMENTS;
    const sweep = stepAngle - 6;
    const rad = (d: number) => (d * Math.PI) / 180;
    for (let i = 0; i < SEGMENTS; i++) {
      const start = i * stepAngle - 90 + 3;
      if (filled[i]) {
        ctx.beginPath();
        ctx.arc(mx, mx, radius, rad(start), rad(start + sweep));
        ctx.strokeStyle = filled[i]!;
        ctx.lineWidth = band;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(mx, mx, radius, rad(start), rad(start + sweep));
      ctx.strokeStyle = outline;
      ctx.lineWidth = band * 0.06;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(mx, mx, side * HUB_R, 0, Math.PI * 2);
    if (filled[HUB]) {
      ctx.fillStyle = filled[HUB]!;
      ctx.fill();
    }
    ctx.strokeStyle = outline;
    ctx.lineWidth = side * 0.012;
    ctx.stroke();
  }, [filled]);

  return (
    <div style={{ position: "relative" }}>
      <canvas
        ref={canvas}
        class="pane-wheel"
        onPointerDown={(e) => {
          if (!props.enabled) return;
          const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
          const piece = pieceAt(e.clientX - r.left, e.clientY - r.top, Math.min(r.width, r.height));
          if (piece !== null) props.onFill(piece);
        }}
      />
      <div class="visually-hidden" style={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clip: "rect(0 0 0 0)" }}>
        {filled.map((it, i) => (
          <button key={i} disabled={!props.enabled || it !== null} onClick={() => props.onFill(i)}>
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}
