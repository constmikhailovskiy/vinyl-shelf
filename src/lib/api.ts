/** iTunes artwork via our Worker (Apple's API is not reliably callable from the browser). */
export async function fetchItunesArtwork(artist: string, title: string): Promise<string | null> {
  const q = new URLSearchParams({ artist, title });
  const res = await fetch(`/api/itunes?${q}`);
  if (!res.ok) return null;
  return ((await res.json()) as { url: string | null }).url;
}
