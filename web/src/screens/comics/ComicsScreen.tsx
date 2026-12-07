// Comics: the official ones, and a small workshop for your own.
// Port of ui/comics/ComicsScreen.kt + ComicViewModel.kt.
//
// Two halves sharing a tab: you come here either to read a story or to tell one. Reading
// opens Blizzard's own gallery; making is a strip of panels with heroes, balloons, and
// pictures you bring or ask the generator for.
import { signal } from "@preact/signals";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import { navigate } from "../../App";
import { deleteStoredImage, isStoredImage, portrait, portraitUrl, preload, rosterFrom, storeImage, type RosterHero } from "../../common/portraits";
import { lang, plural, t } from "../../i18n";
import { localName, raw } from "../../store";
import { Dialog } from "../board/Dialog";
import { Glyph, IconButton } from "../board/icons";
import { Busy, fetchArt, POSE_LABEL, POSES, posePrompt, SCENE_LABEL, SCENES, scenePrompt } from "./aiArt";
import { exportPdf, exportPng, exportVideo } from "./export";
import * as M from "./model";
import { gallery, published } from "./officialComics";
import { drawPanel, PANEL_HEIGHT, PANEL_WIDTH } from "./painter";
import { allStrips, deleteStrip, saveStrip } from "./repository";
import { cutOutBlob } from "./silhouette";
import "./comics.css";

// Module-level, like a ViewModel: the strip survives switching tabs.
const state = signal<M.ComicState>(M.initialComicState());
const saved = signal<M.Strip[]>(allStrips());
const update = (change: (s: M.ComicState) => M.ComicState) => (state.value = change(state.value));

// --- the generator ---------------------------------------------------------------------------

type StudioKind = "Figure" | "Scene";
interface Candidate {
  blob: Blob;
  url: string;
}
/** A round of generation: how many were asked for, and what survived. */
interface Studio {
  kind: StudioKind;
  prompt: string;
  wanted: number;
  ready: Candidate[];
  done: boolean;
}

const studio = signal<Studio | null>(null);
let studioJob: AbortController | null = null;

/** Three figures (about half are refused), two scenes (they almost always come out). */
const FIGURE_TRIES = 3;
const SCENE_TRIES = 2;
/** A busy signal comes back instantly; waiting it out is nearly free. */
const BUSY_RETRIES = 3;

function dropCandidates(s: Studio | null) {
  s?.ready.forEach((c) => URL.revokeObjectURL(c.url));
}

/**
 * Asks for several pictures, one after another (the service serves one caller at a time),
 * publishing each as it lands. The seed is random per round, so asking twice gives
 * different pictures rather than the same rejected one.
 */
function generate(kind: StudioKind, prompt: string) {
  studioJob?.abort();
  dropCandidates(studio.value);
  const job = new AbortController();
  studioJob = job;
  const wanted = kind === "Figure" ? FIGURE_TRIES : SCENE_TRIES;
  studio.value = { kind, prompt, wanted, ready: [], done: false };
  const base = 1 + Math.floor(Math.random() * 100_000);

  (async () => {
    for (let index = 0; index < wanted; index++) {
      if (job.signal.aborted || studio.value?.prompt !== prompt) return;
      const blob = await attempt(prompt, base + index, kind, job.signal).catch(() => null);
      if (job.signal.aborted) return;
      if (blob) {
        const current = studio.value;
        if (current && current.prompt === prompt) {
          studio.value = { ...current, ready: [...current.ready, { blob, url: URL.createObjectURL(blob) }] };
        }
      }
    }
    if (!job.signal.aborted && studio.value) studio.value = { ...studio.value, done: true };
  })();
}

async function attempt(prompt: string, seed: number, kind: StudioKind, signal: AbortSignal): Promise<Blob | null> {
  for (let round = 0; round < BUSY_RETRIES; round++) {
    let blob: Blob | null;
    try {
      blob = await fetchArt(prompt, seed, kind === "Scene", signal);
    } catch (e) {
      if (e instanceof Busy) {
        await new Promise((r) => setTimeout(r, 1500 * (round + 1)));
        continue;
      }
      throw e;
    }
    if (!blob) return null;
    return kind === "Scene" ? blob : cutOutBlob(blob);
  }
  return null;
}

function closeStudio() {
  studioJob?.abort();
  studioJob = null;
  dropCandidates(studio.value);
  studio.value = null;
}

async function choose(candidate: Candidate) {
  const s = studio.value;
  if (!s) return;
  const ref = await storeImage(s.kind === "Scene" ? "scene" : "figure", candidate.blob);
  if (ref) {
    if (s.kind === "Scene") replaceBackground(ref);
    else update((st) => M.addFigure(st, ref));
  }
  closeStudio();
}

/** Sets this panel's picture, and lets go of the old one if no saved strip still uses it. */
function replaceBackground(next: string | null) {
  const previous = M.currentPanel(state.value).background;
  update((st) => M.setBackground(st, next));
  if (previous && previous !== next && isStoredImage(previous)) {
    const inUse = [state.value.strip, ...saved.value].some((s) => M.stripPictures(s).includes(previous));
    if (!inUse) void deleteStoredImage(previous);
  }
}

// --- screen ----------------------------------------------------------------------------------

export default function ComicsScreen({ rest }: { rest: string[] }) {
  const mode = rest[0] === "make" ? "Make" : "Read";
  return (
    <div class="screen comics">
      <h2 class="visually-hidden">{t("tab_comics")}</h2>
      <div class="comics-modes" role="group">
        <button type="button" class="chip" aria-pressed={mode === "Read"} onClick={() => navigate("comics")}>
          {t("comics_read")}
        </button>
        <button type="button" class="chip" aria-pressed={mode === "Make"} onClick={() => navigate("comics", "make")}>
          {t("comics_make")}
        </button>
      </div>
      {mode === "Read" ? <OfficialSection /> : <Workshop />}
    </div>
  );
}

/** A door to Blizzard's gallery, in the reader's language where there is one. */
function OfficialSection() {
  const tag = lang.value;
  const translated = published(tag);
  return (
    <div class="comics-official">
      <section class="panel comics-door">
        <h2 class="comics-door__title">{t("comics_official_title")}</h2>
        <p class="subtle">{t("comics_official_body")}</p>
        {!translated && <p class="subtle small">{t("comics_official_english")}</p>}
        <a class="btn comics-door__open" href={gallery(tag)} target="_blank" rel="noopener noreferrer">
          <Glyph name="openInNew" size={20} />
          {t("comics_official_open")}
        </a>
      </section>
      <p class="subtle small comics-official__note">{t("comics_official_note")}</p>
    </div>
  );
}

type ShareKind = "png" | "pdf" | "video";

function Workshop() {
  const s = state.value;
  const roster = useMemo(() => rosterFrom(raw.value?.wiki), [raw.value]);
  const [sharing, setSharing] = useState<ShareKind | null>(null);
  const [progress, setProgress] = useState(0);
  const [generating, setGenerating] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function share(kind: ShareKind) {
    if (sharing) return;
    setSharing(kind);
    setProgress(0);
    try {
      const strip = state.value.strip;
      if (kind === "png") await exportPng(strip);
      else if (kind === "pdf") await exportPdf(strip);
      else await exportVideo(strip, setProgress);
    } catch {
      // No file, no share sheet - as on Android.
    } finally {
      setSharing(null);
    }
  }

  return (
    <div class="comics-layout">
      <div class="comics-side">
        <input
          type="text"
          class="comics-name"
          value={s.strip.name}
          placeholder={t("comics_name_hint")}
          aria-label={t("comics_name_hint")}
          onInput={(e) => update((st) => M.setName(st, (e.currentTarget as HTMLInputElement).value))}
        />
        <PanelStrip />
        <div class="comics-row comics-actions">
          <button type="button" class="btn ghost" onClick={() => setGenerating(true)}>
            {t("comics_generate")}
          </button>
          <button type="button" class="btn ghost" onClick={() => file.current?.click()}>
            {t("comics_background")}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const input = e.currentTarget as HTMLInputElement;
              const picked = input.files?.[0];
              input.value = "";
              if (!picked) return;
              // Kept per panel in the browser's storage, so the strip still has it tomorrow.
              const ref = await storeImage("panel", picked);
              if (ref) replaceBackground(ref);
            }}
          />
          <button
            type="button"
            class="btn ghost"
            disabled={!s.strip.name.trim()}
            onClick={() => (saved.value = saveStrip(state.value.strip))}
          >
            {t("comics_save")}
          </button>
          <button type="button" class="btn ghost" onClick={() => update(M.reset)}>
            {t("comics_new")}
          </button>
        </div>
        <div class="comics-row comics-share">
          <button type="button" class="btn" disabled={!!sharing} onClick={() => share("png")}>
            {t("comics_export_png")}
          </button>
          <button type="button" class="btn ghost" disabled={!!sharing} onClick={() => share("pdf")}>
            {t("comics_export_pdf")}
          </button>
          <button type="button" class="btn ghost" disabled={!!sharing} onClick={() => share("video")}>
            {t("comics_export_video")}
          </button>
          {sharing && (
            <span class="comics-busy" role="status" aria-live="polite">
              <span class="spinner" aria-hidden="true" />
              {sharing === "video" && <span class="small subtle">{Math.round(progress * 100)}%</span>}
            </span>
          )}
        </div>
        <HeroPicker roster={roster} />
        <SavedStrips />
      </div>

      <PanelCanvas />
      <Selected />

      {/* Labelled: the selected balloon's kind chips carry the same four words above. */}
      <div class="comics-row comics-add">
        <span class="small subtle">{t("comics_add_line")}</span>
        {M.BALLOONS.map((kind) => (
          <button type="button" key={kind} class="chip" onClick={() => update((st) => M.addLine(st, kind))}>
            {t(M.BALLOON_LABEL[kind])}
          </button>
        ))}
      </div>

      {(generating || studio.value) && (
        <StudioSheet
          onDismiss={() => {
            setGenerating(false);
            closeStudio();
          }}
          onChosen={() => setGenerating(false)}
        />
      )}
    </div>
  );
}

/** Ask for pictures, look at what came back, keep one. */
function StudioSheet({ onDismiss, onChosen }: { onDismiss: () => void; onChosen: () => void }) {
  const st = studio.value;
  return (
    <Dialog title={t("comics_generate_title")} onClose={onDismiss} variant="sheet">
      <p class="subtle small">{t("comics_generate_note")}</p>

      <h3 class="comics-sheet__heading">{t("comics_generate_figures")}</h3>
      <div class="comics-sheet__choices">
        {POSES.map((pose) => (
          <button type="button" key={pose} class="chip" onClick={() => generate("Figure", posePrompt(pose))}>
            {t(POSE_LABEL[pose])}
          </button>
        ))}
      </div>

      <h3 class="comics-sheet__heading">{t("comics_generate_scenes")}</h3>
      <div class="comics-sheet__choices">
        {SCENES.map((scene) => (
          <button type="button" key={scene} class="chip" onClick={() => generate("Scene", scenePrompt(scene))}>
            {t(SCENE_LABEL[scene])}
          </button>
        ))}
      </div>

      {st && (
        <div class="comics-sheet__results">
          <p class="comics-sheet__status small subtle" role="status" aria-live="polite">
            {!st.done && <span class="spinner" aria-hidden="true" />}
            {st.done ? plural("comics_generate_done", st.ready.length, st.ready.length) : t("comics_generate_working")}
          </p>
          <ul class="comics-sheet__ready" role="list">
            {st.ready.map((c, i) => (
              <li key={c.url}>
                <button
                  type="button"
                  class={`comics-candidate comics-candidate--${st.kind}`}
                  aria-label={`${i + 1}`}
                  onClick={async () => {
                    await choose(c);
                    onChosen();
                  }}
                >
                  <img src={c.url} alt="" />
                </button>
              </li>
            ))}
          </ul>
          {st.done && st.ready.length === 0 && <p class="small subtle">{t("comics_generate_none")}</p>}
        </div>
      )}
    </Dialog>
  );
}

/** The panels, in order, with the one being worked on marked. */
function PanelStrip() {
  const s = state.value;
  return (
    <div class="comics-row comics-panels">
      <ul class="board-chips board-chips--scroll" role="list">
        {s.strip.panels.map((p, index) => (
          <li key={p.id}>
            <button
              type="button"
              class="chip"
              aria-pressed={s.panelIndex === index}
              onClick={() => update((st) => M.selectPanel(st, index))}
            >
              {t("comics_panel", index + 1)}
            </button>
          </li>
        ))}
      </ul>
      <IconButton icon="add" label={t("comics_add_panel")} onClick={() => update(M.addPanel)} />
      <IconButton
        icon="delete"
        label={t("comics_remove_panel")}
        onClick={() => update(M.removePanel)}
        disabled={s.strip.panels.length <= 1}
      />
    </div>
  );
}

/**
 * The panel itself, drawn by the exporter's own routine - so a balloon that looks right here
 * sits in the same place in the PNG.
 */
function PanelCanvas() {
  const s = state.value;
  const panel = M.currentPanel(s);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [loaded, setLoaded] = useState(0);
  const drag = useRef<{ id: string; pointer: number } | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Pictures arrive asynchronously; draw again once they have.
  const refs = [panel.background, ...panel.actors.map((a) => a.figure)].join("|") + panel.actors.map((a) => a.portrait).join("|");
  useEffect(() => {
    let live = true;
    Promise.all([
      preload([panel.background, ...panel.actors.map((a) => a.figure)]),
      ...panel.actors.map((a) => portrait(a.portrait)),
      document.fonts?.ready,
    ]).then(() => live && setLoaded((n) => n + 1));
    return () => {
      live = false;
    };
  }, [refs]);

  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el || width <= 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = width;
    const h = (width * PANEL_HEIGHT) / PANEL_WIDTH;
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawPanel(ctx, panel, w, h);
  }, [panel, width, loaded]);

  function fraction(e: PointerEvent) {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
  }

  function select(id: string | null) {
    if (!id) update((st) => M.edit(st, null));
    else if (id.startsWith("l")) update((st) => M.edit(st, id));
    else update((st) => M.pick(st, id));
  }

  return (
    <canvas
      ref={canvas}
      class="comics-canvas"
      tabIndex={0}
      aria-label={t("comics_hint")}
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        const at = fraction(e);
        const hit = M.nearest(M.currentPanel(state.value), at.x, at.y);
        select(hit);
        if (hit) {
          drag.current = { id: hit, pointer: e.pointerId };
          try {
            canvas.current!.setPointerCapture(e.pointerId);
          } catch {
            // Pointer already released: nothing to capture.
          }
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.pointer !== e.pointerId) return;
        const at = fraction(e);
        update((st) => (d.id.startsWith("l") ? M.moveLine(st, d.id, at.x, at.y) : M.moveActor(st, d.id, at.x, at.y)));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onKeyDown={(e) => {
        // Keyboard stand-in for dragging: arrows move whatever is selected.
        const st = state.value;
        const id = st.editing ?? st.picked;
        const step = e.shiftKey ? 0.05 : 0.01;
        const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (!id || !d[e.key]) return;
        e.preventDefault();
        const p = M.currentPanel(st);
        const item = p.lines.find((l) => l.id === id) ?? p.actors.find((a) => a.id === id);
        if (!item) return;
        const [dx, dy] = d[e.key];
        update((s2) => (id.startsWith("l") ? M.moveLine(s2, id, item.x + dx, item.y + dy) : M.moveActor(s2, id, item.x + dx, item.y + dy)));
      }}
    />
  );
}

/** The controls for whatever is selected, and a hint when nothing is. */
function Selected() {
  const s = state.value;
  const line = M.currentLine(s);
  const actor = M.currentPanel(s).actors.find((a) => a.id === s.picked);

  if (line) {
    return (
      <div class="comics-selected stack">
        <textarea
          class="comics-line"
          rows={2}
          value={line.text}
          placeholder={t("comics_line_hint")}
          aria-label={t("comics_line_hint")}
          onInput={(e) => update((st) => M.setLineText(st, line.id, (e.currentTarget as HTMLTextAreaElement).value))}
        />
        <div class="comics-row">
          {M.BALLOONS.map((kind) => (
            <button
              type="button"
              key={kind}
              class="chip"
              aria-pressed={line.kind === kind}
              onClick={() => update((st) => M.setLineKind(st, line.id, kind))}
            >
              {t(M.BALLOON_LABEL[kind])}
            </button>
          ))}
          <IconButton icon="delete" label={t("comics_remove_line")} onClick={() => update((st) => M.removeLine(st, line.id))} />
        </div>
      </div>
    );
  }
  if (actor) {
    return (
      <div class="comics-selected comics-row comics-actor">
        {actor.portrait && <img class="portrait" src={portraitUrl(actor.portrait)} alt="" width={32} height={32} />}
        <span class="comics-actor__name">{localName(actor.heroName)}</span>
        <IconButton icon="zoomOut" label={t("comics_smaller")} onClick={() => update((st) => M.scaleActor(st, actor.id, 0.85))} />
        <IconButton icon="zoomIn" label={t("comics_bigger")} onClick={() => update((st) => M.scaleActor(st, actor.id, 1.18))} />
        <IconButton icon="flip" label={t("comics_flip")} onClick={() => update((st) => M.flipActor(st, actor.id))} />
        <IconButton icon="delete" label={t("comics_remove_actor")} onClick={() => update((st) => M.removeActor(st, actor.id))} />
      </div>
    );
  }
  return <p class="comics-selected small subtle">{t("comics_hint")}</p>;
}

function HeroPicker({ roster }: { roster: RosterHero[] }) {
  return (
    <div class="comics-cast">
      <h2 class="comics-heading">{t("comics_cast")}</h2>
      <ul class="comics-cast__list" role="list">
        {roster.map((hero) => (
          <li key={hero.key}>
            <button
              type="button"
              class="comics-cast__hero"
              aria-label={localName(hero.name)}
              title={localName(hero.name)}
              onClick={() => update((st) => M.addActor(st, hero))}
            >
              <img class="portrait" src={portraitUrl(hero.portrait)} alt="" loading="lazy" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SavedStrips() {
  if (saved.value.length === 0) return null;
  return (
    <div class="comics-saved">
      <h2 class="comics-heading">{t("comics_saved")}</h2>
      <ul role="list">
        {saved.value.map((strip) => (
          <li key={strip.name} class="comics-saved__row">
            <button type="button" class="comics-saved__open" onClick={() => update((st) => M.open(st, strip))}>
              {strip.name}
            </button>
            <IconButton
              icon="delete"
              label={`${t("comics_remove_saved")}: ${strip.name}`}
              onClick={() => (saved.value = deleteStrip(strip.name))}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
