import index from "./track-index.json";
import type { Track } from "./types";

// The map uses stable symbol numbers shared with the offline SVG set.
// Do not use timing-map normalization here: "No. 2" is part of a title.
const icons: Record<string, number> = index;
function iconKey(value: string) {
  return value.split(/[\\/]/).pop()!
    .replace(/\.(lib|mp3|wav|aac|flac|ogg|m4a|mp4)$/i, "")
    .replace(/\(1\)$/, "")
    .normalize("NFKD").toLowerCase().replace(/[^\x00-\x7f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export function trackIconId(track: Track) {
  for (const value of [track.source_name, track.title, track.lib_name]) {
    if (!value) continue;
    const key = iconKey(value);
    const id = icons[key] ?? icons[key.replace(/^interlude /, "")];
    if (typeof id === "number") return id;
  }
  return 139; // Music note for future imports
}

export function TrackIcon({track}: {track?: Track | null}) {
  if (!track) return null;
  return (
    <svg className="track-icon" aria-hidden="true" focusable="false" viewBox="0 0 32 32">
      <use href={`/track-icons-v1.svg#t${trackIconId(track)}`} />
    </svg>
  );
}
