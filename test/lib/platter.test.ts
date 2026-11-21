import { describe, expect, it } from "vitest";
import { RPM33_DEG_PER_S, stepPlatter } from "../../src/lib/platter";

const run = (s: { angle: number; speed: number }, on: boolean, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) s = stepPlatter(s, 1 / 60, on);
  return s;
};

describe("platter physics", () => {
  it("plays at 33⅓ rpm: 200 degrees a second", () => {
    expect(RPM33_DEG_PER_S).toBeCloseTo(200, 5);
  });

  it("spins up over about a second, not instantly", () => {
    const early = run({ angle: 0, speed: 0 }, true, 0.2);
    expect(early.speed).toBeGreaterThan(20);
    expect(early.speed).toBeLessThan(RPM33_DEG_PER_S * 0.7);
    const later = run({ angle: 0, speed: 0 }, true, 1.5);
    expect(later.speed).toBeGreaterThan(RPM33_DEG_PER_S * 0.95);
    expect(later.speed).toBeLessThanOrEqual(RPM33_DEG_PER_S);
  });

  it("coasts to a stop when let go, and then stays still", () => {
    const playing = { angle: 0, speed: RPM33_DEG_PER_S };
    const coasting = run(playing, false, 0.4);
    expect(coasting.speed).toBeGreaterThan(0);
    expect(coasting.angle).toBeGreaterThan(30);
    const stopped = run(playing, false, 4);
    expect(stopped.speed).toBe(0);
    expect(run(stopped, false, 1).angle).toBe(stopped.angle);
  });

  it("keeps the angle within one turn", () => {
    const s = run({ angle: 0, speed: RPM33_DEG_PER_S }, true, 10);
    expect(s.angle).toBeGreaterThanOrEqual(0);
    expect(s.angle).toBeLessThan(360);
  });
});
