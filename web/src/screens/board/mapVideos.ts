// A guide video for a map, when someone has made one worth pointing at.
// Port of ui/board/MapVideos.kt: a hand-kept list, author always named, nothing re-hosted.

export interface MapVideo {
  map: string;
  id: string;
  author: string;
  title: string;
}

export const MAP_VIDEOS: MapVideo[] = [
  { map: "kings-row", id: "JP0_CwskQUM", author: "Kajor", title: "The COMPLETE Kings Row Map Guide" },
];

const byMap = new Map(MAP_VIDEOS.map((v) => [v.map, v]));

/** The guide for a map, or null - which is most of them until the list grows. */
export function videoFor(mapKey: string): MapVideo | null {
  return byMap.get(mapKey) ?? null;
}

export function videoUrl(video: MapVideo, seconds?: number): string {
  return `https://www.youtube.com/watch?v=${video.id}` + (seconds != null ? `&t=${seconds}s` : "");
}
