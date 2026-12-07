// Pictures for a comic panel, generated on demand by a free service. Port of data/AiArt.kt.
//
// Every prompt is assembled here from a closed vocabulary - nothing a reader types reaches
// the generator - and no prompt names a hero, a map or the game. Scenes come out well nearly
// every time; figures about one time in three, which is why the workshop asks for several.
//
// The service allows one request at a time and answers 429 to the rest: `Busy` lets the
// caller wait and retry instead of counting it as a failed picture.

export type PoseKey = "Running" | "Aiming" | "Standing" | "Leaping" | "Crouching" | "Cheering" | "Fallen" | "Pointing";
export type SceneKey = "Street" | "Courtyard" | "Rooftop" | "Factory" | "Temple" | "Snow" | "Desert" | "Lab";

const POSE_PHRASES: Record<PoseKey, string> = {
  Running: "running forward",
  Aiming: "aiming a weapon",
  Standing: "standing still, arms at their sides",
  Leaping: "leaping through the air",
  Crouching: "crouching low",
  Cheering: "both arms raised in celebration",
  Fallen: "kneeling on the ground, defeated",
  Pointing: "pointing forward with one arm",
};

const SCENE_PHRASES: Record<SceneKey, string> = {
  Street: "a wide empty city street with tram tracks down the middle",
  Courtyard: "an empty sunlit courtyard with fountains and archways",
  Rooftop: "an empty rooftop above a bright skyline at golden hour",
  Factory: "an empty industrial hall with catwalks and orange machinery",
  Temple: "an empty stone temple corridor with tall red pillars",
  Snow: "an empty snowbound village square with wooden houses",
  Desert: "an empty desert outpost with concrete walls and satellite dishes",
  Lab: "an empty white laboratory hall with glass panels and blue light",
};

export const POSES = Object.keys(POSE_PHRASES) as PoseKey[];
export const SCENES = Object.keys(SCENE_PHRASES) as SceneKey[];

export const POSE_LABEL: Record<PoseKey, string> = {
  Running: "comics_pose_running",
  Aiming: "comics_pose_aiming",
  Standing: "comics_pose_standing",
  Leaping: "comics_pose_leaping",
  Crouching: "comics_pose_crouching",
  Cheering: "comics_pose_cheering",
  Fallen: "comics_pose_fallen",
  Pointing: "comics_pose_pointing",
};

export const SCENE_LABEL: Record<SceneKey, string> = {
  Street: "comics_scene_street",
  Courtyard: "comics_scene_courtyard",
  Rooftop: "comics_scene_rooftop",
  Factory: "comics_scene_factory",
  Temple: "comics_scene_temple",
  Snow: "comics_scene_snow",
  Desert: "comics_scene_desert",
  Lab: "comics_scene_lab",
};

export function posePrompt(pose: PoseKey): string {
  return (
    `one single black silhouette of a person ${POSE_PHRASES[pose]}, alone on an entirely ` +
    "plain white background, whole body, nothing else in the frame, " +
    "no second figure, no wall, no panel, no floor, no shadow, no text, " +
    "flat black shape, vector icon"
  );
}

export function scenePrompt(scene: SceneKey): string {
  return (
    `${SCENE_PHRASES[scene]}, stylised bright cartoon video game environment art, ` +
    "clean shapes, wide establishing shot, no people, no characters, " +
    "no logos, no text, no watermark"
  );
}

/** Where the pictures come from, for the credit the About screen owes it. */
export const CREDIT = "pollinations.ai";

/**
 * The generator's address. Pollinations refuses browser requests that carry an Origin
 * without a Turnstile token (403), so the page goes through the site's own Worker, which
 * forwards `/prompt/...` server-side (site/proxy.js). VITE_AI_PROXY overrides it.
 */
const HOST: string =
  (import.meta.env?.VITE_AI_PROXY as string | undefined) ||
  (import.meta.env?.DEV ? "https://owcompanion.bais.info/app/api/art" : "/app/api/art");

/** The fast model: about fifteen seconds where the others take forty-five. */
const MODEL = "turbo";
const MAX_IMAGE_BYTES = 4_000_000;

export class Busy extends Error {}

export function artUrl(prompt: string, seed: number, wide: boolean): string {
  const width = wide ? 768 : 512;
  return `${HOST}/prompt/${encodeURIComponent(prompt)}?width=${width}&height=512&nologo=true&seed=${seed}&model=${MODEL}`;
}

/**
 * One generated picture, or null when the service answered with something that is not one.
 * Throws `Busy` on 429. The browser's HTTP cache plays the part of Android's disk cache: the
 * same prompt and seed is the same URL.
 */
export async function fetchArt(prompt: string, seed: number, wide: boolean, signal?: AbortSignal): Promise<Blob | null> {
  const timeout = AbortSignal.timeout?.(75_000);
  const signals = [signal, timeout].filter(Boolean) as AbortSignal[];
  const combined = signals.length > 1 && "any" in AbortSignal ? AbortSignal.any(signals) : signals[0];
  let res: Response;
  try {
    res = await fetch(artUrl(prompt, seed, wide), { signal: combined, mode: "cors", credentials: "omit" });
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
  if (res.status === 429) throw new Busy();
  if (!res.ok) return null;
  const blob = await res.blob();
  if (blob.size === 0 || blob.size > MAX_IMAGE_BYTES || !blob.type.startsWith("image/")) return null;
  return blob;
}
