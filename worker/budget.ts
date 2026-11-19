import type { Env } from "./env";

// Claude Haiku 5.5 list prices, USD per token.
const INPUT_USD = 0.1 / 1_000_000;
const OUTPUT_USD = 0.5 / 1_000_000;

export function costUsd(u: { input_tokens: number; output_tokens: number }): number {
  return u.input_tokens * INPUT_USD + u.output_tokens * OUTPUT_USD;
}

const today = () => new Date().toISOString().slice(0, 10);
const key = (day: string) => `spend:${day}`;

/**
 * Soft daily cap. KV is not atomic, so two parallel calls can both pass at the edge;
 * the hard limit is the Anthropic workspace's own spend limit.
 */
export async function underCap(kv: KVNamespace, env: Env, day = today()): Promise<boolean> {
  const cap = Number(env.DAILY_CAP_USD ?? "1");
  const spent = Number((await kv.get(key(day))) ?? "0");
  return spent < cap;
}

export async function addSpend(kv: KVNamespace, usd: number, day = today()): Promise<void> {
  const spent = Number((await kv.get(key(day))) ?? "0");
  await kv.put(key(day), String(spent + usd), { expirationTtl: 2 * 24 * 60 * 60 });
}
