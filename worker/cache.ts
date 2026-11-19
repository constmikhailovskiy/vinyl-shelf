/**
 * Read-through KV cache. Stores only real values: `undefined` and thrown errors are never cached,
 * so an upstream outage does not stick.
 */
export async function cached<T>(
  kv: KVNamespace,
  key: string,
  ttlSec: number,
  fn: () => Promise<T | undefined>,
): Promise<T | undefined> {
  const hit = await kv.get<T>(key, "json");
  if (hit !== null) return hit;
  const value = await fn();
  if (value !== undefined) await kv.put(key, JSON.stringify(value), { expirationTtl: ttlSec });
  return value;
}
