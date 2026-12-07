// Turns a generated picture of a dark figure on a light ground into a cut-out.
// Port of ui/comics/Silhouette.kt, on RGBA pixel data.
//
// It is a border test, not a threshold: what separates a usable picture from an unusable one
// is whether the edge of the frame is clean. About half of all generations are refused, and
// null means "ask for another", not an error.

/** Below this the frame's edge is not background, and nothing here can be trusted. */
export const CLEAN_BORDER = 150;
export const MIN_COVER = 0.03;
export const MAX_COVER = 0.4;
/** Not pure black: the panel's own ink, so a figure belongs to the drawing. */
const INK = [18, 19, 26];

/** Rec. 601 luma, integer, as the Kotlin code computes it. */
const luminance = (d: ArrayLike<number>, i: number) => (d[i] * 77 + d[i + 1] * 151 + d[i + 2] * 28) >> 8;

/** A cut-out (new RGBA buffer, same size), or null when this picture is not one. */
export function cut(data: ArrayLike<number>, width: number, height: number): Uint8ClampedArray | null {
  if (width < 64 || height < 64) return null;

  // The frame's own edge, judged at its tenth percentile rather than its minimum: a single
  // stray dark pixel in a corner is a compression artefact, not a background.
  const edge: number[] = [];
  for (let x = 0; x < width; x++) {
    edge.push(luminance(data, x * 4));
    edge.push(luminance(data, ((height - 1) * width + x) * 4));
  }
  for (let y = 0; y < height; y++) {
    edge.push(luminance(data, y * width * 4));
    edge.push(luminance(data, (y * width + width - 1) * 4));
  }
  edge.sort((a, b) => a - b);
  const darkestEdge = edge[Math.floor(edge.length / 10)];
  if (darkestEdge < CLEAN_BORDER) return null;

  // Halfway between the clean border and black.
  const cutAt = Math.floor(darkestEdge / 2);
  const out = new Uint8ClampedArray(width * height * 4);
  let kept = 0;
  for (let p = 0; p < width * height; p++) {
    const i = p * 4;
    if (luminance(data, i) < cutAt) {
      out[i] = INK[0];
      out[i + 1] = INK[1];
      out[i + 2] = INK[2];
      out[i + 3] = 255;
      kept++;
    }
  }
  // Nearly all figure is a picture of something else; nearly empty is a picture of nothing.
  const covered = kept / (width * height);
  if (covered < MIN_COVER || covered > MAX_COVER) return null;
  return out;
}

/** Decodes a generated picture and cuts it out, as a PNG blob, or null when refused. */
export async function cutOutBlob(source: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  let pixels: ImageData;
  try {
    pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  } catch {
    return null; // a tainted canvas: the picture was not served with CORS
  }
  const result = cut(pixels.data, canvas.width, canvas.height);
  if (!result) return null;
  ctx.putImageData(new ImageData(result as Uint8ClampedArray<ArrayBuffer>, canvas.width, canvas.height), 0, 0);
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/png"));
}
