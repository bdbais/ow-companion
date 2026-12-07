// Turns a board into something you can send to five other people.
// Port of ui/board/BoardExport.kt: a PDF, one page per phase, and a video, each phase held
// two seconds. One drawing routine, so the page and the video always agree.
import {
  buildPdf,
  canvasJpeg,
  deliver,
  exportName,
  makeCanvas,
  recordSlideshow,
} from "../../common/export";
import { loadedImage, loadedPortrait, portrait, preload } from "../../common/portraits";
import type { Board, Frame, Side } from "./model";

export const EXPORT_WIDTH = 1280;
export const EXPORT_HEIGHT = 720;
const TOKEN = 76;
/** How long each phase is held in the video. Long enough to read the caption. */
const FRAME_SECONDS = 2;

/** Blue for your side, red for theirs - the same way the game colours them. */
export const OUR_BLUE = "#4C8DF6";
export const THEIR_RED = "#E0645C";
export const ringFor = (side: Side) => (side === "Ours" ? OUR_BLUE : THEIR_RED);

/** A line with a head, in the direction it points: two strokes back at about thirty degrees. */
export function arrowPath(fromX: number, fromY: number, toX: number, toY: number, head: number): string {
  let d = `M${fromX} ${fromY}L${toX} ${toY}`;
  const dx = toX - fromX;
  const dy = toY - fromY;
  const length = Math.hypot(dx, dy);
  if (length >= 1) {
    const ux = dx / length;
    const uy = dy / length;
    const h = Math.min(head, length / 2);
    d += `M${toX} ${toY}L${toX - (ux * 0.87 - uy * 0.5) * h} ${toY - (uy * 0.87 + ux * 0.5) * h}`;
    d += `M${toX} ${toY}L${toX - (ux * 0.87 + uy * 0.5) * h} ${toY - (uy * 0.87 - ux * 0.5) * h}`;
  }
  return d;
}

/** Draws one phase at export size. Every picture must already be loaded (see `preloadBoard`). */
export function drawFrame(ctx: CanvasRenderingContext2D, board: Board, frame: Frame, index: number): void {
  const W = EXPORT_WIDTH;
  const H = EXPORT_HEIGHT;
  ctx.save();
  ctx.fillStyle = "#121A26";
  ctx.fillRect(0, 0, W, H);

  const image = loadedImage(board.background);
  if (image) {
    // Letterboxed rather than stretched: a map squashed to fit is a map nobody recognises.
    const scale = Math.min(W / image.naturalWidth, H / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, (W - w) / 2, (H - h) / 2, w, h);
  }

  // Arrows first, so a token always sits on top of the line that reaches it.
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  for (const a of frame.arrows) {
    ctx.strokeStyle = ringFor(a.side);
    ctx.stroke(new Path2D(arrowPath(a.fromX * W, a.fromY * H, a.toX * W, a.toY * H, 28)));
  }

  ctx.lineWidth = 6;
  for (const token of frame.tokens) {
    const cx = token.x * W;
    const cy = token.y * H;
    const face = loadedPortrait(token.portrait);
    if (face) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, TOKEN / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(face, cx - TOKEN / 2, cy - TOKEN / 2, TOKEN, TOKEN);
      ctx.restore();
    }
    ctx.strokeStyle = ringFor(token.side);
    ctx.beginPath();
    ctx.arc(cx, cy, TOKEN / 2, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.textBaseline = "alphabetic";
  ctx.font = `700 34px "Barlow Condensed", "Barlow", sans-serif`;
  ctx.fillText(`t${index + 1}`, 28, 52);
  if (frame.caption.trim()) {
    ctx.font = `400 30px "Barlow", sans-serif`;
    ctx.fillText(frame.caption, 96, 52);
  }
  ctx.restore();
}

async function preloadBoard(board: Board): Promise<void> {
  await Promise.all([
    preload([board.background]),
    ...board.frames.flatMap((f) => f.tokens.map((t) => portrait(t.portrait))),
    document.fonts?.ready,
  ]);
}

export async function exportPdf(board: Board): Promise<void> {
  await preloadBoard(board);
  const { canvas, ctx } = makeCanvas(EXPORT_WIDTH, EXPORT_HEIGHT);
  const pages = [];
  for (let i = 0; i < board.frames.length; i++) {
    drawFrame(ctx, board, board.frames[i], i);
    pages.push({
      jpeg: await canvasJpeg(canvas),
      pixelWidth: EXPORT_WIDTH,
      pixelHeight: EXPORT_HEIGHT,
      width: EXPORT_WIDTH,
      height: EXPORT_HEIGHT,
    });
  }
  const pdf = buildPdf(pages);
  await deliver(new Blob([pdf as BlobPart], { type: "application/pdf" }), `${exportName(board.name)}.pdf`);
}

export async function exportVideo(board: Board, onProgress?: (f: number) => void): Promise<void> {
  await preloadBoard(board);
  const { blob, ext } = await recordSlideshow(
    EXPORT_WIDTH,
    EXPORT_HEIGHT,
    board.frames.length,
    FRAME_SECONDS,
    (ctx, i) => drawFrame(ctx, board, board.frames[i], i),
    onProgress,
  );
  await deliver(blob, `${exportName(board.name)}.${ext}`);
}
