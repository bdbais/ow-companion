// A tactics board for a team briefing: hero tokens on a picture, one frame per phase.
// Port of ui/board/BoardScreen.kt + BoardViewModel.kt.
//
// The background is an image the reader picks - Blizzard's photograph of a map, or a
// top-down diagram they already have. The good community diagrams belong to the people who
// drew them, so the app takes whichever view you bring and puts your plan on top.
import { signal } from "@preact/signals";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { deleteStoredImage, isStoredImage, loadImage, portraitUrl, rosterFrom, storeImage } from "../../common/portraits";
import { t } from "../../i18n";
import { localName, raw } from "../../store";
import { arrowPath, exportPdf, exportVideo, ringFor } from "./export";
import { Glyph, IconButton } from "./icons";
import { MapPicker } from "./MapPicker";
import * as M from "./model";
import { allBoards, deleteBoard, saveBoard } from "./repository";
import "./board.css";
import { BoardLock } from "../../common/BoardLock";
import { bindBoard, joinRoom, localChange, room, savedName } from "./room";
import { RoomPanel } from "./RoomPanel";

// Module-level, like a ViewModel: the plan survives switching to another tab and back.
const state = signal<M.BoardState>(M.initialState());
const saved = signal<M.Board[]>(allBoards());
const update = (change: (s: M.BoardState) => M.BoardState) => {
  const before = state.value;
  state.value = change(before);
  // In a shared room every change made here goes to the others; theirs arrive via bindBoard.
  if (state.value.board !== before.board) localChange(before.board, state.value.board);
};
bindBoard(
  () => state.value.board,
  (board) => {
    const frameIndex = Math.min(state.value.frameIndex, board.frames.length - 1);
    state.value = { ...state.value, board, frameIndex };
  },
);

type ExportKind = "pdf" | "video";

/** A narrow-and-tall window: the board takes the height, as on a phone held upright. */
function useLandscape(): boolean {
  const query = "(orientation: landscape)";
  const [landscape, setLandscape] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setLandscape(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return landscape;
}

export default function BoardScreen({ rest }: { rest: string[] }) {
  const s = state.value;
  const frame = M.currentFrame(s);
  const roster = useMemo(() => rosterFrom(raw.value?.wiki), [raw.value]);
  const [picking, setPicking] = useState(false);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [progress, setProgress] = useState(0);
  const landscape = useLandscape();

  // An invite link (#/board/room/<CODE>) joins straight away, once, under the saved name.
  useEffect(() => {
    if (rest[0] === "room" && rest[1] && room.value?.code !== rest[1].toUpperCase()) {
      // location.replace, not history.replaceState: the app must hear the address change, or
      // opening the same link a second time would look already handled.
      void joinRoom(rest[1], savedName()).then(() => location.replace("#/board"));
    }
  }, [rest[0], rest[1]]);

  async function runExport(kind: ExportKind) {
    if (exporting) return;
    setExporting(kind);
    setProgress(0);
    try {
      if (kind === "pdf") await exportPdf(state.value.board);
      else await exportVideo(state.value.board, setProgress);
    } catch {
      // Android swallows a failed export the same way: no file, no share sheet.
    } finally {
      setExporting(null);
    }
  }

  /** Clears a picture this board no longer uses, unless a saved plan still points at it. */
  function release(previous: string | null) {
    if (!isStoredImage(previous) || saved.value.some((b) => b.background === previous)) return;
    void deleteStoredImage(previous);
  }

  function setBackground(next: string | null) {
    const previous = state.value.board.background;
    update((st) => ({ ...st, board: { ...st.board, background: next } }));
    if (previous !== next) release(previous);
  }

  return (
    <div class={`screen board ${landscape ? "is-landscape" : "is-portrait"}`}>
      <h2 class="visually-hidden">{t("tab_board")}</h2>
      <div class="board-layout">
        <div class="board-side">
          <RoomPanel />
          <SavedBoards />
          <FrameStrip />
          <input
            type="text"
            class="board-caption"
            value={frame.caption}
            placeholder={t("board_caption_hint")}
            aria-label={t("board_caption_hint")}
            onInput={(e) => update((st) => M.setCaption(st, (e.currentTarget as HTMLInputElement).value))}
          />
          <HeroStrip roster={roster} />
        </div>

        <BoardSurface />

        {/* Two rows: what you are placing, then what you do with the result. */}
        <div class="board-row board-tools">
          {M.TOOLS.map((tool) => (
            <button
              type="button"
              key={tool}
              class="chip"
              aria-pressed={s.tool === tool}
              onClick={() => update((st) => ({ ...st, tool }))}
            >
              {t(tool === "Move" ? "board_tool_move" : "board_tool_arrow")}
            </button>
          ))}
          {s.tool === "Arrow" && (
            <IconButton icon="undo" label={t("board_undo_arrow")} onClick={() => update(M.undoArrow)} />
          )}
        </div>

        <div class="board-row board-actions">
          <button type="button" class="btn ghost" onClick={() => setPicking(true)}>
            <Glyph name="image" size={20} />
            {t("board_background")}
          </button>
          <span class="board-spacer" />
          {exporting && (
            <span class="board-busy" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true" />
              {exporting === "video" && <span class="small subtle">{Math.round(progress * 100)}%</span>}
            </span>
          )}
          <IconButton icon="pdf" label={t("board_export_pdf")} onClick={() => runExport("pdf")} disabled={!!exporting} />
          <IconButton
            icon="movie"
            label={t("board_export_video")}
            onClick={() => runExport("video")}
            disabled={!!exporting}
          />
        </div>
      </div>

      {picking && (
        <MapPicker
          onPick={(url) => {
            setBackground(url);
            setPicking(false);
          }}
          onPickFile={async (file) => {
            setPicking(false);
            // Kept in the browser's own storage, so a saved plan still has its map tomorrow.
            const ref = await storeImage("board", file);
            if (ref) setBackground(ref);
          }}
          onDismiss={() => setPicking(false)}
        />
      )}
    </div>
  );
}

/** Name it and it keeps; a plan you have to rebuild before every match is not a plan. */
function SavedBoards() {
  const board = state.value.board;
  return (
    <div class="stack board-saved">
      <form
        class="board-row board-name"
        onSubmit={(e) => {
          e.preventDefault();
          if (board.name.trim()) saved.value = saveBoard(state.value.board);
        }}
      >
        <input
          type="text"
          value={board.name}
          placeholder={t("board_name_hint")}
          aria-label={t("board_name_hint")}
          onInput={(e) =>
            update((st) => ({ ...st, board: { ...st.board, name: (e.currentTarget as HTMLInputElement).value } }))
          }
        />
        <button type="submit" class="btn" disabled={!board.name.trim()}>
          {t("board_save")}
        </button>
      </form>
      {saved.value.length > 0 && (
        <ul class="board-chips" role="list">
          {saved.value.map((b) => (
            <li key={b.name} class="saved-chip">
              <button
                type="button"
                class="chip"
                aria-pressed={b.name === board.name}
                onClick={() => update((st) => ({ ...st, board: b, frameIndex: 0 }))}
              >
                {b.name}
              </button>
              <button
                type="button"
                class="saved-chip__remove"
                aria-label={`${t("board_delete_saved")}: ${b.name}`}
                title={t("board_delete_saved")}
                onClick={() => (saved.value = deleteBoard(b.name))}
              >
                <Glyph name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FrameStrip() {
  const s = state.value;
  return (
    <div class="board-row board-frames">
      <ul class="board-chips board-chips--scroll" role="list">
        {s.board.frames.map((f, index) => (
          <li key={f.id}>
            <button
              type="button"
              class="chip"
              aria-pressed={index === s.frameIndex}
              onClick={() => update((st) => M.selectFrame(st, index))}
            >
              {t("board_frame", index + 1)}
            </button>
          </li>
        ))}
      </ul>
      <IconButton icon="add" label={t("board_add_frame")} onClick={() => update(M.addFrame)} />
      <IconButton
        icon="delete"
        label={t("board_remove_frame")}
        onClick={() => update(M.removeFrame)}
        disabled={s.board.frames.length <= 1}
      />
    </div>
  );
}

const TOKEN_SIZE = 46;
const LONG_PRESS_MS = 500;
const SLOP = 8;

type Pt = { x: number; y: number };

/** Pointer capture, which throws when the pointer is already gone; losing it is harmless. */
function capture(el: Element, id: number) {
  try {
    el.setPointerCapture(id);
  } catch {
    // The drag still works while the pointer stays over the element.
  }
}

function BoardSurface() {
  const s = state.value;
  const frame = M.currentFrame(s);
  const outer = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // Busan is three maps in one picture and most map images are far wider than a phone, so
  // the whole thing - background and tokens together - zooms and pans as one.
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState<Pt>({ x: 0, y: 0 });
  const [drawing, setDrawing] = useState<{ from: Pt; to: Pt } | null>(null);
  const view = useRef({ scale: 1, pan: { x: 0, y: 0 }, size: { w: 0, h: 0 } });
  view.current = { scale, pan, size };

  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ kind: "pan" | "pinch" | "arrow" | "token"; startDist?: number; startScale?: number; last?: Pt; token?: string; origin?: Pt; tokenStart?: Pt; moved?: boolean } | null>(null);
  const press = useRef<{ timer: number; at: Pt } | null>(null);

  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Zoom and pan are bounded by however much the zoom actually revealed.
  function clampPan(p: Pt, sc: number): Pt {
    const { w, h } = view.current.size;
    const lx = (w * (sc - 1)) / 2;
    const ly = (h * (sc - 1)) / 2;
    return { x: Math.min(lx, Math.max(-lx, p.x)), y: Math.min(ly, Math.max(-ly, p.y)) };
  }
  function zoomTo(next: number) {
    const sc = Math.min(8, Math.max(1, next));
    setScale(sc);
    setPan((p) => clampPan(p, sc));
  }

  /** A pointer on screen, in the board's own unzoomed pixels. */
  function local(e: PointerEvent | MouseEvent): Pt {
    const rect = outer.current!.getBoundingClientRect();
    const { w, h } = view.current.size;
    const { scale: sc, pan: p } = view.current;
    return {
      x: (e.clientX - rect.left - w / 2 - p.x) / sc + w / 2,
      y: (e.clientY - rect.top - h / 2 - p.y) / sc + h / 2,
    };
  }

  function cancelPress() {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  }

  function startPress(tokenId: string, e: PointerEvent) {
    cancelPress();
    press.current = {
      at: { x: e.clientX, y: e.clientY },
      timer: window.setTimeout(() => {
        press.current = null;
        gesture.current = null;
        setDrawing(null);
        update((st) => M.removeToken(st, tokenId));
      }, LONG_PRESS_MS),
    };
  }

  function onSurfaceDown(e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    capture(outer.current!, e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.value.tool === "Arrow") {
      // In arrow mode a drag draws rather than pans, so the two never fight.
      const at = local(e);
      gesture.current = { kind: "arrow", origin: { x: e.clientX, y: e.clientY } };
      setDrawing({ from: at, to: at });
      return;
    }
    if (pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { kind: "pinch", startDist: Math.hypot(a.x - b.x, a.y - b.y), startScale: view.current.scale, last: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    } else if (!gesture.current || gesture.current.kind !== "token") {
      gesture.current = { kind: "pan", last: { x: e.clientX, y: e.clientY } };
    }
  }

  function onSurfaceMove(e: PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (press.current && Math.hypot(e.clientX - press.current.at.x, e.clientY - press.current.at.y) > SLOP) cancelPress();
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "arrow") {
      const to = local(e);
      setDrawing((d) => (d ? { ...d, to } : d));
    } else if (g.kind === "token" && g.token && g.origin && g.tokenStart) {
      const { w, h } = view.current.size;
      if (!w || !h) return;
      const sc = view.current.scale;
      update((st) =>
        M.moveToken(st, g.token!, g.tokenStart!.x + (e.clientX - g.origin!.x) / sc / w, g.tokenStart!.y + (e.clientY - g.origin!.y) / sc / h),
      );
    } else if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const sc = Math.min(8, Math.max(1, (g.startScale ?? 1) * (dist / (g.startDist || dist))));
      const last = g.last ?? mid;
      setScale(sc);
      setPan((p) => clampPan({ x: p.x + mid.x - last.x, y: p.y + mid.y - last.y }, sc));
      g.last = mid;
    } else if (g.kind === "pan" && g.last) {
      const dx = e.clientX - g.last.x;
      const dy = e.clientY - g.last.y;
      g.last = { x: e.clientX, y: e.clientY };
      setPan((p) => clampPan({ x: p.x + dx, y: p.y + dy }, view.current.scale));
    }
  }

  function onSurfaceUp(e: PointerEvent) {
    pointers.current.delete(e.pointerId);
    cancelPress();
    const g = gesture.current;
    if (g?.kind === "arrow") {
      const { w, h } = view.current.size;
      setDrawing((d) => {
        if (d && g.origin && Math.hypot(e.clientX - g.origin.x, e.clientY - g.origin.y) > 24 && w > 0 && h > 0) {
          update((st) => M.addArrow(st, d.from.x / w, d.from.y / h, d.to.x / w, d.to.y / h));
        }
        return null;
      });
      gesture.current = null;
    } else if (pointers.current.size === 1 && g?.kind === "pinch") {
      const [p] = [...pointers.current.values()];
      gesture.current = { kind: "pan", last: p };
    } else if (pointers.current.size === 0) {
      gesture.current = null;
    }
  }

  function onTokenDown(token: M.Token, e: PointerEvent) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    startPress(token.id, e);
    if (state.value.tool !== "Move") return; // the surface starts an arrow; long press still removes
    e.stopPropagation();
    capture(outer.current!, e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { kind: "token", token: token.id, origin: { x: e.clientX, y: e.clientY }, tokenStart: { x: token.x, y: token.y } };
  }

  function onTokenKey(token: M.Token, e: KeyboardEvent) {
    const step = e.shiftKey ? 0.05 : 0.01;
    const moves: Record<string, Pt> = { ArrowLeft: { x: -step, y: 0 }, ArrowRight: { x: step, y: 0 }, ArrowUp: { x: 0, y: -step }, ArrowDown: { x: 0, y: step } };
    if (moves[e.key]) {
      e.preventDefault();
      update((st) => M.moveToken(st, token.id, token.x + moves[e.key].x, token.y + moves[e.key].y));
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      update((st) => M.removeToken(st, token.id));
    }
  }

  const tokenPx = TOKEN_SIZE / scale;
  const step = Math.min(size.w, size.h) / 10;

  return (
    <div
      ref={outer}
      class={`board-surface tool-${s.tool}`}
      onPointerDown={onSurfaceDown}
      onPointerMove={onSurfaceMove}
      onPointerUp={onSurfaceUp}
      onPointerCancel={onSurfaceUp}
      onWheel={(e) => {
        // Ctrl + wheel, which is also what a trackpad pinch sends.
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        zoomTo(view.current.scale * Math.exp(-e.deltaY * 0.0025));
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div class="board-layer" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}>
        {s.board.background ? (
          <BackgroundImage src={s.board.background} />
        ) : (
          // A grid rather than an empty rectangle, so positions can be talked about even
          // when nobody has brought a picture of the map. A zero step would never advance.
          step > 0 && (
            <svg class="board-grid" width={size.w} height={size.h} aria-hidden="true">
              {Array.from({ length: Math.max(0, Math.ceil(size.w / step) - 1) }, (_, i) => (
                <line key={`x${i}`} x1={(i + 1) * step} y1={0} x2={(i + 1) * step} y2={size.h} />
              ))}
              {Array.from({ length: Math.max(0, Math.ceil(size.h / step) - 1) }, (_, i) => (
                <line key={`y${i}`} x1={0} y1={(i + 1) * step} x2={size.w} y2={(i + 1) * step} />
              ))}
            </svg>
          )
        )}

        <svg class="board-arrows" width={size.w} height={size.h} aria-hidden="true">
          {frame.arrows.map((a) => (
            <path
              key={a.id}
              d={arrowPath(a.fromX * size.w, a.fromY * size.h, a.toX * size.w, a.toY * size.h, (5 / scale) * 4)}
              stroke={ringFor(a.side)}
              stroke-width={5 / scale}
            />
          ))}
          {drawing && (
            <path
              d={arrowPath(drawing.from.x, drawing.from.y, drawing.to.x, drawing.to.y, (5 / scale) * 4)}
              stroke={ringFor(s.adding)}
              stroke-opacity={0.6}
              stroke-width={5 / scale}
            />
          )}
        </svg>

        <BoardLock heroKeys={frame.tokens.map((token) => token.heroKey)} class="board-lock" />

        {frame.tokens.map((token) => {
          // Tokens keep their size on screen however far the map is zoomed.
          const left = Math.max(0, size.w * token.x - tokenPx / 2);
          const top = Math.max(0, size.h * token.y - tokenPx / 2);
          const name = localName(token.heroName);
          const team = t(token.side === "Ours" ? "board_side_ours" : "board_side_theirs");
          return (
            <button
              type="button"
              key={token.id}
              class="board-token"
              style={{
                left: `${left}px`,
                top: `${top}px`,
                width: `${tokenPx}px`,
                height: `${tokenPx}px`,
                borderColor: ringFor(token.side),
                borderWidth: `${3 / scale}px`,
              }}
              aria-label={`${name} (${team})`}
              title={name}
              onPointerDown={(e) => onTokenDown(token, e)}
              onKeyDown={(e) => onTokenKey(token, e)}
              onContextMenu={(e) => {
                // Right click is the mouse's long press.
                e.preventDefault();
                cancelPress();
                update((st) => M.removeToken(st, token.id));
              }}
              onDblClick={() => update((st) => M.removeToken(st, token.id))}
            >
              <img src={portraitUrl(token.portrait)} alt="" draggable={false} />
              <span
                class="board-token__remove"
                role="button"
                aria-label={t("board_remove_token")}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  cancelPress();
                  update((st) => M.removeToken(st, token.id));
                }}
              >
                ×
              </span>
            </button>
          );
        })}
      </div>

      {scale > 1 && (
        <button
          type="button"
          class="board-fit"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => {
            setScale(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          {t("board_reset_zoom")}
        </button>
      )}
    </div>
  );
}

function BackgroundImage({ src }: { src: string }) {
  // Stored pictures are resolved through the shared cache into an object URL.
  const [url, setUrl] = useState<string | null>(isStoredImage(src) ? null : src);
  useEffect(() => {
    if (!isStoredImage(src)) {
      setUrl(src);
      return;
    }
    let live = true;
    loadImage(src).then((img) => {
      if (live) setUrl(img?.src ?? null);
    });
    return () => {
      live = false;
    };
  }, [src]);
  return url ? <img class="board-bg" src={url} alt="" draggable={false} /> : null;
}

function HeroStrip({ roster }: { roster: M.RosterHero[] }) {
  const s = state.value;
  const taken = M.alreadyPlaced(s);
  return (
    <div class="board-heroes">
      {/* Which team a tap adds to sits on the strip itself: under the board it went unseen,
          and the other team's tokens looked missing. */}
      <div class="board-team" role="group" aria-label={t("board_add_to")}>
        <span class="board-team__label">{t("board_add_to")}</span>
        {M.SIDES.map((side) => (
          <button
            type="button"
            key={side}
            class={`chip side-chip side-${side}`}
            aria-pressed={s.adding === side}
            onClick={() => update((st) => ({ ...st, adding: side }))}
          >
            <span class="side-dot" style={{ background: ringFor(side) }} aria-hidden="true" />
            {t(side === "Ours" ? "board_side_ours" : "board_side_theirs")}
          </button>
        ))}
      </div>
      <p class="small subtle">{t("board_hint_web")}</p>
      <ul class="hero-strip" role="list">
        {roster.map((hero) => {
          const isTaken = taken.has(hero.key);
          const name = localName(hero.name);
          return (
            <li key={hero.key}>
              <button
                type="button"
                class="hero-pick"
                aria-pressed={isTaken}
                aria-label={isTaken ? `${name}: ${t("board_remove_token")}` : name}
                title={isTaken ? t("board_remove_token") : name}
                onClick={() => update((st) => (isTaken ? M.removeHero(st, hero.key) : M.addHero(st, hero)))}
              >
                {/* Greyed rather than hidden: a vanishing hero would look lost. */}
                <img
                  class="portrait"
                  src={portraitUrl(hero.portrait)}
                  alt=""
                  loading="lazy"
                  style={{ borderColor: isTaken ? "var(--outline)" : ringFor(s.adding) }}
                />
                <span class="hero-pick__name">{name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
