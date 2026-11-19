import { describe, expect, it } from "vitest";
import { createRateQueue } from "../../src/lib/queue";

describe("createRateQueue", () => {
  it("spaces jobs at least the interval apart", async () => {
    let t = 0;
    const starts: number[] = [];
    const clock = { now: () => t, sleep: async (ms: number) => { t += ms; } };
    const run = createRateQueue(1100, clock);
    await Promise.all([1, 2, 3].map(() => run(async () => { starts.push(t); })));
    expect(starts).toEqual([0, 1100, 2200]);
  });
  it("keeps going after a failed job", async () => {
    let t = 0;
    const run = createRateQueue(10, { now: () => t, sleep: async (ms) => { t += ms; } });
    await expect(run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await expect(run(async () => 42)).resolves.toBe(42);
  });
  it("runs a priority job before jobs already waiting", async () => {
    let t = 0;
    const order: string[] = [];
    const run = createRateQueue(100, { now: () => t, sleep: async (ms) => { t += ms; } });
    const a = run(async () => { order.push("a"); });
    const b = run(async () => { order.push("b"); });
    const c = run(async () => { order.push("search"); }, { priority: true });
    await Promise.all([a, b, c]);
    expect(order).toEqual(["a", "search", "b"]);
  });
});
