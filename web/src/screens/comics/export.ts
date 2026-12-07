// A strip you can send to somebody: one picture, one page, or a short clip.
// Port of ui/comics/ComicExport.kt. All three go through the panel painter, so the three
// files always show the same strip: panels in one column on paper, nothing else on the
// sheet - no title, no watermark, no app name.
import { buildPdf, canvasBlob, canvasJpeg, deliver, exportName, makeCanvas, recordSlideshow } from "../../common/export";
import { portrait, preload } from "../../common/portraits";
import type { Strip } from "./model";
import { drawPanel, PANEL_HEIGHT, PANEL_WIDTH } from "./painter";

const MARGIN = 40;
const GUTTER = 28;
/** How long a panel is held in the video. Long enough to read a couple of balloons. */
const PANEL_SECONDS = 3;
const PAPER = "#E8E2D2";

const sheetWidth = () => PANEL_WIDTH + MARGIN * 2;
export function sheetHeight(strip: Strip): number {
  const count = Math.max(1, strip.panels.length);
  return MARGIN * 2 + count * PANEL_HEIGHT + (count - 1) * GUTTER;
}

/** Everything the strip will draw, loaded, so the painter can be synchronous. */
export async function preloadStrip(strip: Strip): Promise<void> {
  await Promise.all([
    preload(strip.panels.flatMap((p) => [p.background, ...p.actors.map((a) => a.figure)])),
    ...strip.panels.flatMap((p) => p.actors.map((a) => portrait(a.portrait))),
    document.fonts?.ready,
  ]);
}

function drawSheet(strip: Strip): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(sheetWidth(), sheetHeight(strip));
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  strip.panels.forEach((panel, index) => {
    const top = MARGIN + index * (PANEL_HEIGHT + GUTTER);
    ctx.save();
    ctx.translate(MARGIN, top);
    ctx.beginPath();
    ctx.rect(0, 0, PANEL_WIDTH, PANEL_HEIGHT);
    ctx.clip();
    drawPanel(ctx, panel, PANEL_WIDTH, PANEL_HEIGHT);
    ctx.restore();
  });
  return canvas;
}

export async function exportPng(strip: Strip): Promise<void> {
  await preloadStrip(strip);
  const blob = await canvasBlob(drawSheet(strip), "image/png");
  await deliver(blob, `${exportName(strip.name, "strip")}.png`);
}

/** One page holding the whole strip: a comic is as long as it is, so the page is too. */
export async function exportPdf(strip: Strip): Promise<void> {
  await preloadStrip(strip);
  const canvas = drawSheet(strip);
  const pdf = buildPdf([
    { jpeg: await canvasJpeg(canvas, 0.92), pixelWidth: canvas.width, pixelHeight: canvas.height, width: canvas.width, height: canvas.height },
  ]);
  await deliver(new Blob([pdf as BlobPart], { type: "application/pdf" }), `${exportName(strip.name, "strip")}.pdf`);
}

export async function exportVideo(strip: Strip, onProgress?: (f: number) => void): Promise<void> {
  await preloadStrip(strip);
  const { blob, ext } = await recordSlideshow(
    PANEL_WIDTH,
    PANEL_HEIGHT,
    strip.panels.length,
    PANEL_SECONDS,
    (ctx, i) => drawPanel(ctx, strip.panels[i], PANEL_WIDTH, PANEL_HEIGHT),
    onProgress,
  );
  await deliver(blob, `${exportName(strip.name, "strip")}.${ext}`);
}
