export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

interface Pending {
  job: () => Promise<unknown>;
  resolve(v: unknown): void;
  reject(e: unknown): void;
}

export type Run = <T>(job: () => Promise<T>, opts?: { priority?: boolean }) => Promise<T>;

/**
 * Runs jobs one at a time, each starting at least `minIntervalMs` after the previous one.
 * Priority jobs (a visitor's search) go ahead of waiting background jobs (cover lookups).
 */
export function createRateQueue(minIntervalMs: number, clock: Clock = realClock): Run {
  const urgent: Pending[] = [];
  const normal: Pending[] = [];
  let busy = false;
  let lastStart = -Infinity;

  function pump() {
    if (busy) return;
    busy = true;
    void (async () => {
      for (let next = urgent.shift() ?? normal.shift(); next; next = urgent.shift() ?? normal.shift()) {
        const wait = lastStart + minIntervalMs - clock.now();
        if (wait > 0) await clock.sleep(wait);
        lastStart = clock.now();
        try {
          next.resolve(await next.job());
        } catch (e) {
          next.reject(e);
        }
      }
      busy = false;
    })();
  }

  return function run<T>(job: () => Promise<T>, opts: { priority?: boolean } = {}): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      (opts.priority ? urgent : normal).push({ job, resolve: resolve as (v: unknown) => void, reject });
      pump();
    });
  };
}
