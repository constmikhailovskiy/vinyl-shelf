import { z } from "zod";
import type { Fact } from "../shared/types";
import type { Llm } from "./llm";
import type { Article } from "./wikipedia";

// A full stop after these is not the end of a sentence: "No. 7", "Mr. Guthrie", "St. Albans", "U.K. Albums".
const ABBREV = /(?:\b(?:Mr|Mrs|Ms|Dr|St|No|Nos|Vol|vs|Jr|Sr|Co|Inc|Ltd|ca|feat|ft|Op|pp|cf|e\.g|i\.e)|\b[A-Z](?:\.[A-Z])*)\.$/;
// Sentence end: . ! or ? (with closing quotes or brackets), whitespace, then a capital letter.
const END = /[.!?]["\u201d\u2019')\]]*\s+(?=["\u201c\u2018(]?[A-Z])/g;
const MIN_SENTENCE = 40;

/**
 * The article's prose as sentences, in order. Each one appears word for word in the article (whitespace
 * collapsed), so a fact that points at sentence N quotes it exactly. Headings and fragments under 40
 * characters are left out.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  const push = (s: string) => { const t = s.trim(); if (t.length >= MIN_SENTENCE) out.push(t); };
  for (const para of text.split(/\n+/)) {
    const line = para.replace(/\s+/g, " ").trim();
    if (!line || /^=+.*=+$/.test(line)) continue;
    let start = 0;
    END.lastIndex = 0;
    for (let m = END.exec(line); m; m = END.exec(line)) {
      const end = m.index + m[0].trimEnd().length;
      const piece = line.slice(start, end);
      if (ABBREV.test(piece)) continue;
      // Inside an open quotation ("It's in the trees! It's coming!") a ! or ? does not end the sentence.
      if ((piece.match(/["\u201c\u201d]/g) ?? []).length % 2 === 1) continue;
      push(piece);
      start = m.index + m[0].length;
    }
    push(line.slice(start));
  }
  return out;
}

/** The model points at sentences by number; the quote is that sentence, so it is exact by construction. */
export function fromNumbered(picks: { text: string; sentence: number }[], sentences: string[]): Fact[] {
  const used = new Set<number>();
  const out: Fact[] = [];
  for (const p of picks) {
    const quote = sentences[p.sentence - 1];
    if (!quote || used.has(p.sentence)) continue;
    if (!p.text.trim() || p.text.length > 300) continue;
    used.add(p.sentence);
    out.push({ text: p.text, quote });
  }
  return out;
}

export const FACTS_SYSTEM =
  "You write short fun facts about one music album for a record-collector site. You get the album's Wikipedia " +
  "article as numbered sentences; use only them. Pick the 3 or 4 most surprising or telling facts (fewer if " +
  "there is little to say). For each, write one plain sentence (max 30 words) and give the number of the " +
  "sentence it comes from.";

const Schema = z.object({ facts: z.array(z.object({ text: z.string(), sentence: z.number().int() })) });

export async function buildFacts(article: Article, llm: Llm): Promise<{ facts: Fact[]; usd: number }> {
  const sentences = splitSentences(article.text);
  const numbered = sentences.map((s, i) => `[${i + 1}] ${s}`).join("\n");
  const user = `Article title: ${article.title}\n\n<sentences>\n${numbered}\n</sentences>`;
  const { data, usd } = await llm.parse(Schema, FACTS_SYSTEM, user);
  return { facts: fromNumbered(data?.facts ?? [], sentences).slice(0, 4), usd };
}
