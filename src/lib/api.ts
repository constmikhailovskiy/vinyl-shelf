import type { Details, FactsData, Rec, Section } from "../../shared/types";

async function section<T>(url: string): Promise<Section<T>> {
  try {
    const res = await fetch(url);
    if (!res.ok && res.status !== 200) return { status: "error" };
    return (await res.json()) as Section<T>;
  } catch {
    return { status: "error" };
  }
}

const q = (artist: string, title: string) => new URLSearchParams({ artist, title }).toString();

export const fetchDetails = (releaseId: number) => section<Details>(`/api/details/${releaseId}`);
export const fetchFacts = (artist: string, title: string) => section<FactsData>(`/api/facts?${q(artist, title)}`);
export const fetchRecs = (artist: string, title: string) => section<{ recs: Rec[] }>(`/api/recs?${q(artist, title)}`);

/**
 * iTunes artwork via our Worker (Apple's API is not reliably callable from the browser).
 * `null` means iTunes answered and has no match; a failed lookup throws, so it is not remembered as a miss.
 */
export async function fetchItunesArtwork(artist: string, title: string): Promise<string | null> {
  const res = await fetch(`/api/itunes?${q(artist, title)}`);
  if (!res.ok) throw new Error(`iTunes lookup ${res.status}`);
  return ((await res.json()) as { url: string | null }).url;
}
