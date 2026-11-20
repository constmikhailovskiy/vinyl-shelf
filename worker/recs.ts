import { z } from "zod";
import { albumKey } from "../shared/normalize";
import type { Candidate, Rec } from "../shared/types";
import type { FetchFn } from "./http";
import type { Llm } from "./llm";
import { relatedCandidates } from "./deezer";

const LASTFM = "https://ws.audioscrobbler.com/2.0/";

async function lastfm(params: Record<string, string>, key: string, fetchFn: FetchFn): Promise<unknown> {
  const q = new URLSearchParams({ ...params, api_key: key, format: "json", autocorrect: "1" });
  const res = await fetchFn(`${LASTFM}?${q}`);
  if (!res.ok) throw new Error(`Last.fm ${res.status}`);
  return res.json();
}

interface LfAlbum { name: string; mbid?: string; artist?: { name: string }; image?: { "#text": string; size: string }[] }

/**
 * The only albums the model may recommend. Deezer's related artists first (no key needed); Last.fm's similar
 * artists when Deezer has nothing or fails and a Last.fm key is set.
 */
export async function getCandidates(artist: string, lastfmKey: string | undefined, fetchFn: FetchFn): Promise<Candidate[]> {
  let deezerError: unknown = null;
  try {
    const fromDeezer = await relatedCandidates(artist, fetchFn);
    if (fromDeezer.length) return fromDeezer;
  } catch (e) {
    deezerError = e;
  }
  if (lastfmKey) return lastfmCandidates(artist, lastfmKey, fetchFn);
  if (deezerError) throw deezerError;
  return [];
}

/** Albums by the 6 most similar artists on Last.fm (top 5 each). */
async function lastfmCandidates(artist: string, key: string, fetchFn: FetchFn): Promise<Candidate[]> {
  const sim = (await lastfm({ method: "artist.getsimilar", artist, limit: "6" }, key, fetchFn)) as {
    similarartists?: { artist?: { name: string }[] };
  };
  const names = (sim.similarartists?.artist ?? []).map((a) => a.name).slice(0, 6);
  const lists = await Promise.all(
    names.map(async (name) => {
      const top = (await lastfm({ method: "artist.gettopalbums", artist: name, limit: "5" }, key, fetchFn)) as {
        topalbums?: { album?: LfAlbum[] };
      };
      return top.topalbums?.album ?? [];
    }),
  );
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const a of lists.flat()) {
    const by = a.artist?.name ?? "";
    if (!a.name || a.name === "(null)" || !by) continue;
    const k = albumKey(by, a.name);
    if (seen.has(k)) continue;
    seen.add(k);
    const image = a.image?.find((i) => i.size === "extralarge")?.["#text"];
    out.push({ artist: by, title: a.name, ...(a.mbid ? { mbid: a.mbid } : {}), ...(image ? { image } : {}) });
  }
  return out;
}

/** Keeps only picks that match a candidate; the candidate's own spelling, mbid and image win. */
export function keepCandidates(picks: Rec[], candidates: Candidate[]): Rec[] {
  const byKey = new Map(candidates.map((c) => [albumKey(c.artist, c.title), c]));
  const out: Rec[] = [];
  for (const p of picks) {
    if (!p.why.trim() || p.why.length > 200) continue;
    const c = byKey.get(albumKey(p.artist, p.title));
    if (c && !out.some((o) => o.artist === c.artist && o.title === c.title)) out.push({ ...c, why: p.why });
  }
  return out;
}

export const RECS_SYSTEM =
  "You recommend albums to a record collector. From the candidate list only, pick up to 10 albums that share " +
  "the mood and sound of the seed album. Rank best first. For each, write one sentence (max 20 words) on why it " +
  "fits, mentioning something concrete (producer, era, label, sound).";

const Schema = z.object({ picks: z.array(z.object({ artist: z.string(), title: z.string(), why: z.string() })) });

export async function rankRecs(
  seed: { artist: string; title: string },
  candidates: Candidate[],
  llm: Llm,
): Promise<{ recs: Rec[]; usd: number }> {
  const list = candidates.map((c) => `- ${c.artist} — ${c.title}`).join("\n");
  const user = `Seed album: ${seed.artist} — ${seed.title}\n\nCandidates:\n${list}`;
  const { data, usd } = await llm.parse(Schema, RECS_SYSTEM, user);
  return { recs: keepCandidates(data?.picks ?? [], candidates).slice(0, 10), usd };
}
