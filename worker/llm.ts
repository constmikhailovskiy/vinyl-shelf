import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import { costUsd } from "./budget";

export interface Llm {
  /** `data: null` when the model refused or the output did not parse. */
  parse<T>(schema: z.ZodType<T>, system: string, user: string): Promise<{ data: T | null; usd: number }>;
}

export const MODEL = "claude-haiku-5-5";

export function anthropicLlm(apiKey: string): Llm {
  const client = new Anthropic({ apiKey });
  return {
    async parse<T>(schema: z.ZodType<T>, system: string, user: string) {
      const msg = await client.messages.parse({
        model: MODEL,
        max_tokens: 2000,
        system,
        messages: [{ role: "user", content: user }],
        output_config: { effort: "low", format: zodOutputFormat(schema) },
      });
      const usd = costUsd(msg.usage);
      if (msg.stop_reason === "refusal") return { data: null, usd };
      return { data: (msg.parsed_output as T | null) ?? null, usd };
    },
  };
}
