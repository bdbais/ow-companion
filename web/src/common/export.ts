// Exports shared by the tactics board and the comic strip: the file-naming rule, a small
// dependency-free PDF writer, a canvas slideshow recorder, and handing the file to the reader.
//
// Port of ui/common/ExportName.kt and ui/common/FrameVideo.kt. Android writes an MP4 with
// MediaCodec; a browser has MediaRecorder, which writes MP4 where the browser can and WebM
// everywhere else.

/**
 * What an exported file is called, given whatever the reader named the thing.
 *
 * Letters and digits in any script survive; everything else becomes a dash, a run of dashes
 * collapses to one, and the ends are trimmed. A name that survives as nothing falls back.
 * Same rule as ExportName.kt (Kotlin's Unicode-aware isLetterOrDigit).
 */
export function exportName(raw: string, fallback = "board"): string {
  const mapped = Array.from(raw)
    .map((ch) => (/^[\p{L}\p{Nd}]$/u.test(ch) || ch === "-" ? ch : "-"))
    .join("");
  const out = mapped.replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
  return out.trim() === "" ? fallback : out;
}

// --- PDF -------------------------------------------------------------------------------------

export type PdfPage = {
  /** Baseline JPEG bytes. */
  jpeg: Uint8Array;
  /** Pixel size of the JPEG. */
  pixelWidth: number;
  pixelHeight: number;
  /** Page size in points; Android's PdfDocument used the pixel size, and so does this. */
  width: number;
  height: number;
};

/**
 * A PDF with one full-bleed JPEG per page. Small enough to write by hand: the JPEG is
 * embedded as-is with DCTDecode, so nothing is re-encoded.
 */
export function buildPdf(pages: PdfPage[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: () => void) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    body();
    push("\nendobj\n");
  };

  push("%PDF-1.4\n%âãÏÓ\n");
  // 1 catalog, 2 pages, then per page: page, image, content.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  object(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  object(2, () => push(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  pages.forEach((page, i) => {
    const pageId = 3 + i * 3;
    const imageId = pageId + 1;
    const contentId = pageId + 2;
    const w = fmt(page.width);
    const h = fmt(page.height);
    object(pageId, () =>
      push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
          `/Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      ),
    );
    object(imageId, () => {
      push(
        `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      );
      push(page.jpeg);
      push("\nendstream");
    });
    const content = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    object(contentId, () => push(`<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`));
  });

  const count = 3 + pages.length * 3;
  const xref = length;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id++) table += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** A canvas as JPEG bytes for a PDF page. */
export async function canvasJpeg(canvas: HTMLCanvasElement, quality = 0.9): Promise<Uint8Array> {
  const blob = await canvasBlob(canvas, "image/jpeg", quality);
  return new Uint8Array(await blob.arrayBuffer());
}

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), type, quality),
  );
}

export function makeCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no 2d context");
  return { canvas, ctx };
}

// --- Video -----------------------------------------------------------------------------------

export const FRAME_RATE = 15;

/** The best container this browser can record: MP4 where offered, WebM otherwise. */
export function videoFormat(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates: [string, string][] = [
    ["video/mp4;codecs=avc1", "mp4"],
    ["video/mp4", "mp4"],
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "webm"],
    ["video/webm", "webm"],
  ];
  for (const [mime, ext] of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  }
  return null;
}

/**
 * A slideshow as a video: draw picture `n`, hold it `secondsEach`, move on.
 *
 * Recorded in real time, because MediaRecorder only records what a stream plays. Frames are
 * pushed by hand (`requestFrame`) so a still canvas still produces a steady frame rate.
 */
export async function recordSlideshow(
  width: number,
  height: number,
  count: number,
  secondsEach: number,
  draw: (ctx: CanvasRenderingContext2D, index: number) => void,
  onProgress?: (fraction: number) => void,
): Promise<{ blob: Blob; ext: string; mime: string }> {
  const format = videoFormat();
  if (!format) throw new Error("MediaRecorder unavailable");
  const { canvas, ctx } = makeCanvas(width, height);
  draw(ctx, 0);
  const stream = canvas.captureStream(0);
  const track = stream.getVideoTracks()[0] as MediaStreamTrack & { requestFrame?: () => void };
  const recorder = new MediaRecorder(stream, { mimeType: format.mime, videoBitsPerSecond: 4_000_000 });
  const parts: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) parts.push(e.data);
  };
  const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));
  recorder.start(1000);

  const perPicture = secondsEach * FRAME_RATE;
  const total = count * perPicture;
  const start = performance.now();
  for (let frame = 0; frame < total; frame++) {
    const index = Math.floor(frame / perPicture);
    // Redrawn every tick: a canvas that has not changed emits no frame, and the clip would
    // end at the last change instead of holding the final picture.
    draw(ctx, index);
    track.requestFrame?.();
    onProgress?.(frame / total);
    const due = start + ((frame + 1) * 1000) / FRAME_RATE;
    await wait(Math.max(0, due - performance.now()));
  }
  recorder.stop();
  await stopped;
  track.stop();
  onProgress?.(1);
  return { blob: new Blob(parts, { type: format.mime.split(";")[0] }), ext: format.ext, mime: format.mime };
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// --- Handing it over -------------------------------------------------------------------------

/**
 * Android hands every export to the share sheet. The web equivalent: on a touch device that
 * can share files, the share sheet; otherwise (or when sharing is refused, for instance
 * because a long export used up the click's permission) a download.
 */
export async function deliver(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (coarse && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // the reader closed the sheet
    }
  }
  download(blob, filename);
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
