// Port of ui/common/FieldArt.kt: the drawings a panel is painted with, packed into one file.
//
// One masked, deflated asset rather than a folder of images: a scanner hunting for image
// headers walks past it. Obfuscation, not protection - the key is in masked.ts.
//
// Layout once unmasked and inflated (zlib): a 4-byte big-endian header length, a JSON header
// mapping each piece to [x, y, width, height] in the sheet, then the PNG sheet itself.
import { unmaskBytes } from "./masked";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FieldArt {
  sheet: CanvasImageSource;
  /** Where a named piece sits; undefined leaves a gap rather than failing. */
  get(name: string): Box | undefined;
}

const ASSET = "field.bin";

/** Split an inflated body into its header and image bytes. Exposed for tests. */
export function splitBody(body: Uint8Array): { boxes: Record<string, Box>; image: Uint8Array } {
  const headerLength = ((body[0] << 24) | (body[1] << 16) | (body[2] << 8) | body[3]) >>> 0;
  const header = new TextDecoder("utf-8").decode(body.subarray(4, 4 + headerLength));
  const json = JSON.parse(header) as Record<string, number[]>;
  const boxes: Record<string, Box> = {};
  for (const [name, a] of Object.entries(json)) {
    boxes[name] = { x: a[0], y: a[1], width: a[2], height: a[3] };
  }
  return { boxes, image: body.subarray(4 + headerLength) };
}

export async function inflate(packed: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Unmask and inflate the raw file. */
export async function unpack(masked: Uint8Array): Promise<{ boxes: Record<string, Box>; image: Uint8Array }> {
  return splitBody(await inflate(unmaskBytes(masked)));
}

let cached: Promise<FieldArt | null> | null = null;

/** Loaded once and shared; null when anything goes wrong, so the panel draws its fallback. */
export function loadFieldArt(): Promise<FieldArt | null> {
  cached ??= (async () => {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}${ASSET}`);
      if (!response.ok) return null;
      const { boxes, image } = await unpack(new Uint8Array(await response.arrayBuffer()));
      const sheet = await createImageBitmap(new Blob([image as BlobPart], { type: "image/png" }));
      return { sheet, get: (name: string) => boxes[name] };
    } catch {
      return null;
    }
  })();
  return cached;
}
