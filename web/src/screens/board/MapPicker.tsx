// Choosing what the plan is drawn on. Port of ui/board/MapPicker.kt: Blizzard's photograph
// of each map, a named link to a guide video where one exists, or a picture from the device.
import { useEffect, useRef, useState } from "preact/hooks";
import { loadMaps, mapUrl } from "../../data/dataset";
import { t } from "../../i18n";
import { Dialog } from "./Dialog";
import { videoFor, videoUrl } from "./mapVideos";

export interface GameMap {
  key: string;
  name: string;
  modes: string[];
  location: string | null;
  country: string | null;
  image: string | null;
}

let cached: GameMap[] | null = null;

/** maps.json, read once: a few kilobytes that never change. */
export async function gameMaps(): Promise<GameMap[]> {
  if (cached) return cached;
  try {
    const raw = (await loadMaps()) as { maps?: unknown };
    const list = Array.isArray(raw?.maps) ? raw.maps : [];
    cached = list.map((m) => {
      const o = (m ?? {}) as Record<string, unknown>;
      return {
        key: typeof o.key === "string" ? o.key : "",
        name: typeof o.name === "string" ? o.name : "",
        modes: Array.isArray(o.modes) ? o.modes.filter((x): x is string => typeof x === "string") : [],
        location: typeof o.location === "string" ? o.location : null,
        country: typeof o.country === "string" ? o.country : null,
        image: typeof o.image === "string" ? o.image : null,
      };
    });
    return cached;
  } catch {
    return [];
  }
}

export function MapPicker({
  onPick,
  onPickFile,
  onDismiss,
}: {
  /** A map's picture URL. */
  onPick: (url: string) => void;
  /** A picture the reader brought. */
  onPickFile: (file: File) => void;
  onDismiss: () => void;
}) {
  const [maps, setMaps] = useState<GameMap[]>([]);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    gameMaps().then((all) => setMaps(all.filter((m) => m.image)));
  }, []);

  return (
    <Dialog
      title={t("board_map_title")}
      onClose={onDismiss}
      actions={
        <>
          <button type="button" class="btn ghost" onClick={onDismiss}>
            {t("board_map_cancel")}
          </button>
          <button type="button" class="btn" onClick={() => file.current?.click()}>
            {t("board_map_own")}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const picked = (e.currentTarget as HTMLInputElement).files?.[0];
              if (picked) onPickFile(picked);
            }}
          />
        </>
      }
    >
      <p class="subtle small board-map-note">{t("board_map_note")}</p>
      <ul class="board-map-grid">
        {maps.map((map) => {
          const guide = videoFor(map.key);
          const mode = map.modes[0] ?? "";
          return (
            <li key={map.key} class="board-map-card">
              <button type="button" class="board-map-pick" onClick={() => onPick(mapUrl(map.image)!)}>
                <img src={mapUrl(map.image)} alt="" loading="lazy" decoding="async" />
                <span class="board-map-name">{map.name}</span>
              </button>
              {guide ? (
                // Named, because pointing at someone's work without saying whose is not on.
                <a class="board-map-meta board-map-guide" href={videoUrl(guide)} target="_blank" rel="noopener noreferrer">
                  {t("board_map_guide", guide.author)}
                </a>
              ) : (
                <span class="board-map-meta subtle">{mode.charAt(0).toUpperCase() + mode.slice(1)}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
