import { z } from "zod";
import { albumKey } from "../shared/normalize";
import type { Candidate, Rec } from "../shared/types";
import type { FetchFn } from "./http";
import type { Llm } from "./llm";
import { relatedCandidates } from "./deezer";

/** The only albums the model may recommend: albums by Deezer's related artists (no key needed). Throws when Deezer fails. */
export function getCandidates(artist: string, fetchFn: FetchFn): Promise<Candidate[]> {
  return relatedCandidates(artist, fetchFn);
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
