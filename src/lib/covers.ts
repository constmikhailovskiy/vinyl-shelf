import { albumKey, colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import type { Mb } from "./mb";

export interface CoverDeps {
  mb: Mb;
  /** true when the image URL actually loads. */
  probe(url: string): Promise<boolean>;
  itunes(artist: string, title: string): Promise<string | null>;
  now(): Date;
}

const RETRY_MISS_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const CAA = "https://coverartarchive.org";

const quote = (s: string) => `"${s.replace(/["\\]/g, " ")}"`;

/**
 * Finds a cover: Cover Art Archive (linked release, then a release group found by name),
 * then iTunes. A miss is remembered and not retried for 7 days.
 */
export async function resolveCover(album: Album, deps: CoverDeps, cached?: CoverInfo): Promise<CoverInfo> {
  if (cached) {
    const age = deps.now().getTime() - new Date(cached.resolvedAt).getTime();
    if (cached.url !== null || age < RETRY_MISS_AFTER_MS) return cached;
  }
  const fallback = colorFromString(album.labels[0] ?? album.artist);
  const done = (url: string | null, extra: Partial<CoverInfo> = {}): CoverInfo => ({
    url, ...fallback, resolvedAt: deps.now().toISOString(), ...extra,
  });

  const tried = new Set<string>();
  const tryUrl = async (url: string) => {
    if (tried.has(url)) return false;
    tried.add(url);
    return deps.probe(url);
  };

  if (album.mbReleaseGroupId) {
    const url = `${CAA}/release-group/${album.mbReleaseGroupId}/front-500`;
    if (await tryUrl(url)) return done(url, { mbReleaseGroupId: album.mbReleaseGroupId });
  }
  if (album.discogsReleaseId) {
    const linked = await deps.mb.forDiscogs(album.discogsReleaseId);
    if (linked) {
      const url = `${CAA}/release/${linked.releaseId}/front-500`;
      if (await tryUrl(url)) return done(url);
    }
  }
  if (!album.mbReleaseGroupId) {
    const key = albumKey(album.artist, album.title);
    const found = await deps.mb.searchReleaseGroups(`releasegroup:${quote(album.title)} AND artist:${quote(album.artist)}`);
    const match = found.find((a) => albumKey(a.artist, a.title) === key);
    if (match?.mbReleaseGroupId) {
      const url = `${CAA}/release-group/${match.mbReleaseGroupId}/front-500`;
      if (await tryUrl(url)) return done(url, { mbReleaseGroupId: match.mbReleaseGroupId });
    }
  }
  const itunes = await deps.itunes(album.artist, album.title);
  return done(itunes);
}

/** Average colour of a loaded image, or null when the browser blocks reading it. */
export function dominantColor(img: HTMLImageElement): string | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]!; g += d[i + 1]!; b += d[i + 2]!; }
    const n = d.length / 4;
    const hex = (v: number) => Math.round(v / n).toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  } catch {
    return null;
  }
}

const IMAGE_TIMEOUT_MS = 10_000;

/** Loads an image; null after an error or 10 s, so one stalled image never blocks the cover loop. */
function loadImage(url: string, cors: boolean): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
    if (cors) img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

/** Checks that an image URL actually loads. */
export async function probeImage(url: string): Promise<boolean> {
  return (await loadImage(url, false)) !== null;
}

/** Average colour of the cover at `url`, or null when it can't be read. */
export async function coverColor(url: string): Promise<string | null> {
  const img = await loadImage(url, true);
  return img ? dominantColor(img) : null;
}
