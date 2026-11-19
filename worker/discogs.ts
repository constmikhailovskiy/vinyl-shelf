import type { Details } from "../shared/types";
import { USER_AGENT, type FetchFn } from "./http";

/** Genres, styles and release date of one Discogs release. `null` when Discogs has no such release. */
export async function getDetails(releaseId: number, token: string, fetchFn: FetchFn): Promise<Details | null> {
  const res = await fetchFn(`https://api.discogs.com/releases/${releaseId}`, {
    headers: { authorization: `Discogs token=${token}`, "user-agent": USER_AGENT },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Discogs ${res.status}`);
  const d = (await res.json()) as { genres?: string[]; styles?: string[]; released?: string };
  return { genres: d.genres ?? [], styles: d.styles ?? [], released: d.released || null };
}
