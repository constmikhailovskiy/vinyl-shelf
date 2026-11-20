import { albumKey } from "../shared/normalize";
import { USER_AGENT, type FetchFn } from "./http";

export interface Article { title: string; url: string; text: string }

const MAX_CHARS = 20_000; // enough for the facts, keeps the prompt small
const WIKI = "https://en.wikipedia.org";

const folded = (s: string) => albumKey("", s).slice(1);

// Sections that are lists or bookkeeping, not story: the model should never pick a "fact" from these.
const LIST_SECTION =
  /^(track ?listings?|personnel|credits|charts?|weekly charts|year-end charts|certifications?( and sales)?|sales|release history|accolades|references|notes|citations|sources|bibliography|further reading|external links|see also)$/i;

/**
 * The article without its list sections (track listing, personnel, charts, references…) and their subsections,
 * so the prompt is prose only: smaller, and no chart positions dressed up as fun facts.
 */
export function cleanArticle(text: string): string {
  const out: string[] = [];
  let dropLevel = 0; // heading level of the list section being dropped, 0 = keeping
  for (const line of text.split("\n")) {
    const h = /^(=+)\s*(.*?)\s*=+\s*$/.exec(line);
    if (h) {
      const level = h[1]!.length;
      if (dropLevel && level > dropLevel) continue; // a subsection of a dropped section
      dropLevel = LIST_SECTION.test(h[2]!) ? level : 0;
      if (dropLevel) continue;
    } else if (dropLevel) {
      continue;
    }
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** The English Wikipedia article about this album, or null when there is none. */
export async function findArticle(artist: string, title: string, fetchFn: FetchFn): Promise<Article | null> {
  const headers = { "user-agent": USER_AGENT };
  const q = encodeURIComponent(`${title} ${artist} album`);
  const search = await fetchFn(`${WIKI}/w/rest.php/v1/search/page?q=${q}&limit=5`, { headers });
  if (!search.ok) throw new Error(`Wikipedia search ${search.status}`);
  const pages = ((await search.json()) as { pages?: { title: string; description?: string | null }[] }).pages ?? [];
  const want = folded(title);
  const by = folded(artist);
  // Exact title, or "Title (… album)". The artist must appear in the description or the qualifier,
  // so "Blue" by Joni Mitchell never gets the facts of "Blue Lines" or Weezer's "Blue".
  const page = pages.find((p) => {
    const m = /^(.*?)\s*\(([^)]*)\)$/.exec(p.title);
    const base = folded(m ? m[1]! : p.title);
    const qualifier = folded(m?.[2] ?? "");
    const desc = folded(p.description ?? "");
    if (base !== want) return false;
    if (!/album|soundtrack|\bep\b/.test(`${desc} ${qualifier}`)) return false;
    return desc.includes(by) || qualifier.includes(by);
  });
  if (!page) return null;

  const t = encodeURIComponent(page.title);
  const res = await fetchFn(
    `${WIKI}/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&formatversion=2&titles=${t}`,
    { headers },
  );
  if (!res.ok) throw new Error(`Wikipedia extract ${res.status}`);
  const data = (await res.json()) as { query?: { pages?: { title: string; extract?: string }[] } };
  const p = data.query?.pages?.[0];
  if (!p?.extract) return null;
  return { title: p.title, url: `${WIKI}/wiki/${encodeURI(p.title.replace(/ /g, "_"))}`, text: cleanArticle(p.extract).slice(0, MAX_CHARS) };
}
