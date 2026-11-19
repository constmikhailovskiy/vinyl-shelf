export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/** Runs jobs one at a time, each starting at least `minIntervalMs` after the previous one. */
export function createRateQueue(minIntervalMs: number, clock: Clock = realClock) {
  let tail: Promise<unknown> = Promise.resolve();
  let lastStart = -Infinity;
  return function run<T>(job: () => Promise<T>): Promise<T> {
    const result = tail.then(async () => {
      const wait = lastStart + minIntervalMs - clock.now();
      if (wait > 0) await clock.sleep(wait);
      lastStart = clock.now();
      return job();
    });
    tail = result.catch(() => undefined);
    return result;
  };
}
