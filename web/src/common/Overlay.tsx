// The full-screen dialog the panels open in, and the frame clock they step by.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import "./panels.css";

export function Overlay(props: {
  onDismiss: () => void;
  background: string;
  label?: string;
  children: ComponentChildren;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dismiss = useRef(props.onDismiss);
  dismiss.current = props.onDismiss;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        dismiss.current();
      }
    };
    addEventListener("keydown", on);
    const first = ref.current?.querySelector<HTMLElement>("[data-autofocus], button, canvas[tabindex]");
    first?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("keydown", on);
      document.body.style.overflow = scroll;
      before?.focus?.();
    };
  }, []);

  return (
    <div class="pane" role="dialog" aria-modal="true" aria-label={props.label} ref={ref} style={{ background: props.background }}>
      {props.children}
    </div>
  );
}

/** A small dialog over the panel, the AlertDialog of the Kotlin. */
export function Sheet(props: { title: ComponentChildren; children: ComponentChildren; actions: ComponentChildren; onDismiss: () => void }) {
  return (
    <div class="pane-sheet-back" onClick={(e) => e.target === e.currentTarget && props.onDismiss()}>
      <div class="pane-sheet" role="alertdialog" aria-modal="true">
        <div class="pane-sheet-title">{props.title}</div>
        <div class="pane-sheet-body">{props.children}</div>
        <div class="pane-sheet-actions">{props.actions}</div>
      </div>
    </div>
  );
}

/**
 * Calls `tick(dt)` once per animation frame while `running`, with dt in seconds capped at
 * 0.05 so a stall cannot teleport everything through everything else. Returns a frame
 * counter that changes every tick, to re-render.
 */
export function useFrames(running: boolean, tick: (dt: number) => void): number {
  const [frame, setFrame] = useState(0);
  const latest = useRef(tick);
  latest.current = tick;

  useEffect(() => {
    if (!running) return;
    let previous = 0;
    let id = 0;
    const loop = (now: number) => {
      const dt = previous === 0 ? 0 : Math.min(Math.max((now - previous) / 1000, 0), 0.05);
      previous = now;
      latest.current(dt);
      setFrame((f) => f + 1);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [running]);

  return frame;
}

/** Keeps a canvas's backing store matched to its CSS size and the screen's pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const ratio = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, w, h };
}

export function Mono(props: { size: number; tint: string; children: ComponentChildren; class?: string }) {
  return (
    <span class={"pane-mono " + (props.class ?? "")} style={{ fontSize: `${props.size}px`, color: props.tint }}>
      {props.children}
    </span>
  );
}

/** `Color.copy(alpha = a)` for a #RRGGBB tint. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
