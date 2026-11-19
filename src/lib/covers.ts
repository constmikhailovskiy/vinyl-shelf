import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";

export interface CoverDeps {
  /** URL of the cover, null when no source has one; throws when a source failed. */
  cover(artist: string, title: string): Promise<string | null>;
  now(): Date;
}

const RETRY_MISS_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Finds a cover through our Worker. A miss is remembered and not retried for 7 days. */
export async function resolveCover(album: Album, deps: CoverDeps, cached?: CoverInfo): Promise<CoverInfo> {
  if (cached) {
    const age = deps.now().getTime() - new Date(cached.resolvedAt).getTime();
    if (cached.url !== null || age < RETRY_MISS_AFTER_MS) return cached;
  }
  const url = await deps.cover(album.artist, album.title);
  return { url, ...colorFromString(album.labels[0] ?? album.artist), resolvedAt: deps.now().toISOString() };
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
function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS);
    img.crossOrigin = "anonymous";
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

/** Average colour of the cover at `url`, or null when it can't be read. */
export async function coverColor(url: string): Promise<string | null> {
  const img = await loadImage(url);
  return img ? dominantColor(img) : null;
}
