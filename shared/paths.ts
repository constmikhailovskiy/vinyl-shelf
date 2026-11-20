/** "deezer-123" (as in record links) → "deezer:123". Older MusicBrainz ids contain hyphens, so split on the known prefix. */
export function recordIdFromPath(param: string): string {
  const m = /^(discogs|deezer|mb-rg)-(.+)$/.exec(param);
  return m ? `${m[1]}:${m[2]}` : param;
}
