// Port of ChartRowView.kt and the TimeAxis / ChartBody parts of ChartScreen.kt.
//
// One scroll container holds the ruler and every row, so the timelines scroll in lockstep
// while the label column stays put (it is sticky). Each shot is a rectangle whose area is
// the damage it deals; rows are SVG paths, so they stay crisp at any screen density, and the
// time axis is stretched by the SVG viewBox, so zooming is a width change rather than a
// redraw. Pinch, or Ctrl + wheel, zooms; + and - do the same from the keyboard.

import { memo } from "preact/compat";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import { t } from "../../i18n";
import { mediaUrl } from "../../data/dataset";
import { MAX_TIME, TIMESCALE } from "../../sim/simulator";
import {
  CHART_PADDING_LEFT,
  LABEL_COLUMN,
  SHOT_STRIDE,
  chartWidth,
  isOutOfRange,
  labelStep,
  rowHeightOf,
  timeToPx,
  type ChartRow,
} from "./chartModel";
import { setZoom, zoom as zoomSignal } from "./chartStore";
import { localised } from "../../store";
import { fixed, heroColor } from "./names";

const TIMELINE = MAX_TIME * TIMESCALE;

/** All of a row's shots as one path, in unzoomed timeline pixels. */
function shotsPath(row: ChartRow, height: number): string {
  const s = row.train.shots;
  const mid = height / 2;
  let d = "";
  for (let o = 0; o < s.length; o += SHOT_STRIDE) {
    const time = s[o];
    const duration = s[o + 1];
    const damage = s[o + 2];
    const h = s[o + 4];
    if (damage <= 0 || h <= 0) continue;
    const timed = !Number.isNaN(duration);
    const w = timed ? duration * TIMESCALE : s[o + 3];
    // Non-finite sizes draw nothing on Android's canvas; an SVG path would reject the row.
    if (!(w > 0) || !Number.isFinite(w) || !Number.isFinite(h) || !Number.isFinite(time)) continue;
    const centre = time * TIMESCALE;
    // A shot that occupies time starts when it lands; an instantaneous one is centred on it.
    const left = timed ? centre : centre - w / 2;
    d += `M${left.toFixed(3)} ${(mid - h / 2).toFixed(3)}h${w.toFixed(3)}v${h.toFixed(3)}h${(-w).toFixed(3)}z`;
  }
  return d;
}

const Row = memo(function Row({ row, distance, zoom }: { row: ChartRow; distance: number; zoom: number }) {
  const height = rowHeightOf(row);
  // A weapon that cannot reach the target goes grey and says why, rather than reading as
  // missing data.
  const outOfRange = isOutOfRange(row.spec, distance);
  const color = outOfRange ? "var(--steel)" : heroColor(row.hero?.color);
  const portrait = mediaUrl(row.hero?.portrait);
  return (
    <div class="chart-row" style={{ height: `${height + 4}px` }}>
      <div class="chart-label">
        <div class="chart-label-top">
          <span class="chart-face" style={{ background: color, opacity: outOfRange ? 0.4 : 1 }}>
            {portrait && <img src={portrait} alt="" loading="lazy" decoding="async" width={24} height={24} />}
          </span>
          <span class={`chart-hero${outOfRange ? " dim" : ""}`}>{localised(row.spec.hero)}</span>
          <span class={`chart-dps${outOfRange ? " out" : ""}`} style={{ color }}>
            {outOfRange ? t("chart_out_of_range") : fixed(row.train.dps, 1)}
          </span>
        </div>
        <div class="chart-weapon">{localised(row.spec.baseWeapon ?? row.spec.name)}</div>
        {row.spec.perk !== null && (
          <div class="chart-perk" style={{ color }}>
            {t("chart_with_perk", row.spec.perk)}
          </div>
        )}
      </div>
      <div class="chart-timeline" style={{ width: `${chartWidth(zoom)}px` }}>
        <svg
          viewBox={`0 0 ${TIMELINE} ${height}`}
          width={TIMELINE * zoom}
          height={height}
          preserveAspectRatio="none"
          style={{ marginLeft: `${CHART_PADDING_LEFT}px` }}
          aria-hidden="true"
        >
          <path d={shotsPath(row, height)} fill={color} />
        </svg>
      </div>
    </div>
  );
});

/** Second-by-second ruler above the rows. */
function TimeAxis({ zoom }: { zoom: number }) {
  const step = labelStep(zoom);
  const width = chartWidth(zoom);
  const ticks = [];
  for (let second = 0; second <= Math.trunc(MAX_TIME); second++) {
    const x = timeToPx(second, zoom);
    const major = second % step === 0;
    ticks.push(
      <g key={second}>
        <line x1={x} x2={x} y1={20 - (major ? 7 : 4)} y2={20} stroke="currentColor" stroke-opacity={major ? 0.7 : 0.3} />
        {major && (
          <text x={x} y={9} text-anchor="middle" fill="currentColor">
            {second}
          </text>
        )}
      </g>,
    );
  }
  return (
    <div class="chart-axis">
      <div class="chart-label chart-axis-label">{t("chart_time_axis")}</div>
      <svg width={width} height={20} class="chart-axis-ticks" aria-hidden="true">
        {ticks}
        <line x1={0} x2={width} y1={19.5} y2={19.5} stroke="currentColor" stroke-opacity={0.5} />
      </svg>
    </div>
  );
}

export function ChartView({ rows, distance, resetKey }: { rows: ChartRow[]; distance: number; resetKey: string }) {
  const zoom = zoomSignal.value;
  const scroller = useRef<HTMLDivElement>(null);
  /** Timeline time under the pointer when a zoom started, kept still while it changes. */
  const anchor = useRef<{ time: number; offset: number } | null>(null);
  const pinch = useRef<{ pointers: Map<number, number>; start: number; zoom: number } | null>(null);

  // Changing the sort or the filters rebuilds the list under a scroll position that no
  // longer means anything, so go back to the top.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [resetKey]);

  useLayoutEffect(() => {
    const el = scroller.current;
    const a = anchor.current;
    if (!el || !a) return;
    el.scrollLeft = LABEL_COLUMN + timeToPx(a.time, zoom) - a.offset;
    anchor.current = null;
  }, [zoom]);

  const zoomAround = (factor: number, clientX: number | null) => {
    const el = scroller.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const offset = clientX === null ? LABEL_COLUMN + (rect.width - LABEL_COLUMN) / 2 : clientX - rect.left;
    const current = zoomSignal.value;
    const time = (el.scrollLeft + offset - LABEL_COLUMN - CHART_PADDING_LEFT) / (TIMESCALE * current);
    anchor.current = { time: Math.max(0, time), offset };
    setZoom(current * factor);
  };

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomAround(Math.exp(-e.deltaY * 0.0025), e.clientX);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    const p = pinch.current ?? { pointers: new Map<number, number>(), start: 0, zoom: zoomSignal.value };
    p.pointers.set(e.pointerId, e.clientX);
    if (p.pointers.size === 2) {
      const [a, b] = [...p.pointers.values()];
      p.start = Math.abs(a - b) || 1;
      p.zoom = zoomSignal.value;
    }
    pinch.current = p;
  };
  const onPointerMove = (e: PointerEvent) => {
    const p = pinch.current;
    if (!p || !p.pointers.has(e.pointerId)) return;
    p.pointers.set(e.pointerId, e.clientX);
    if (p.pointers.size !== 2) return;
    const [a, b] = [...p.pointers.values()];
    const spread = Math.abs(a - b) || 1;
    const target = p.zoom * (spread / p.start);
    zoomAround(target / zoomSignal.value, (a + b) / 2);
  };
  const onPointerEnd = (e: PointerEvent) => {
    const p = pinch.current;
    if (!p) return;
    p.pointers.delete(e.pointerId);
    if (p.pointers.size === 0) pinch.current = null;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "+" || e.key === "=") zoomAround(1.25, null);
    else if (e.key === "-" || e.key === "_") zoomAround(0.8, null);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={scroller}
      class="chart-scroll"
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onKeyDown={onKeyDown}
    >
      <div class="chart-content" style={{ width: `${LABEL_COLUMN + chartWidth(zoom)}px` }}>
        <TimeAxis zoom={zoom} />
        {rows.map((row) => (
          <Row key={row.id} row={row} distance={distance} zoom={zoom} />
        ))}
      </div>
    </div>
  );
}
