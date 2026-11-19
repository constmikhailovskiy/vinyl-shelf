import { z } from "zod";
import type { Fact } from "../shared/types";
import type { Llm } from "./llm";
import type { Article } from "./wikipedia";

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Keeps only facts whose quote really appears in the article: the model may not invent. */
export function keepGrounded(facts: Fact[], text: string): Fact[] {
  const haystack = squash(text);
  return facts.filter((f) => f.quote.trim().length > 0 && haystack.includes(squash(f.quote)));
}

export const FACTS_SYSTEM =
  "You write short fun facts about one music album for a record-collector site. Use only the article provided. " +
  "For each fact give one plain sentence (max 30 words) and the exact sentence from the article it comes from, " +
  "copied character for character. Return 3 or 4 facts; fewer if the article has little to say.";

const Schema = z.object({ facts: z.array(z.object({ text: z.string(), quote: z.string() })) });

export async function buildFacts(article: Article, llm: Llm): Promise<{ facts: Fact[]; usd: number }> {
  const user = `Article title: ${article.title}\n\n<article>\n${article.text}\n</article>`;
  const { data, usd } = await llm.parse(Schema, FACTS_SYSTEM, user);
  return { facts: keepGrounded(data?.facts ?? [], article.text).slice(0, 4), usd };
}
