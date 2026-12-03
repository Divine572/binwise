/** Sliding-window rate limiter: at most `max` requests per `windowMs`. */
export class RateLimiter {
  private stamps: number[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly max: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Resolves when a request may be sent. Calls are served in order. */
  acquire(): Promise<void> {
    const next = this.queue.then(async () => {
      for (;;) {
        const t = this.now();
        while (this.stamps.length && this.stamps[0]! <= t - this.windowMs) this.stamps.shift();
        if (this.stamps.length < this.max) {
          this.stamps.push(t);
          return;
        }
        await this.sleep(this.stamps[0]! + this.windowMs - t + 1);
      }
    });
    this.queue = next.catch(() => undefined);
    return next;
  }
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    readonly body: string,
  ) {
    super(`HTTP ${status} for ${url}: ${body.slice(0, 200)}`);
  }
}

export type CallStats = { network: number; cacheHits: number; retries: number; errors: number };

export type FetchJsonOptions = {
  headers?: Record<string, string>;
  limiter: RateLimiter;
  stats: CallStats;
  retries?: number;
  /** URL used in errors and logs. Pass a version without secrets. */
  redactedUrl?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
};

/** GET JSON with rate limiting and exponential backoff on 429 and 5xx. */
export async function fetchJson<T>(url: string, o: FetchJsonOptions): Promise<T> {
  const retries = o.retries ?? 5;
  const f = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const shown = o.redactedUrl ?? url;
  for (let attempt = 0; ; attempt++) {
    await o.limiter.acquire();
    o.stats.network++;
    let res: Response;
    try {
      res = await f(url, { headers: { accept: "application/json", ...o.headers } });
    } catch (e) {
      if (attempt >= retries) {
        o.stats.errors++;
        throw e;
      }
      o.stats.retries++;
      await sleep(backoff(attempt));
      continue;
    }
    if (res.ok) return (await res.json()) as T;
    const body = await res.text().catch(() => "");
    if ((res.status === 429 || res.status >= 500) && attempt < retries) {
      o.stats.retries++;
      const ra = Number(res.headers.get("retry-after"));
      await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : backoff(attempt));
      continue;
    }
    o.stats.errors++;
    throw new HttpError(res.status, shown, body);
  }
}

function backoff(attempt: number): number {
  return Math.min(30_000, 500 * 2 ** attempt) + Math.floor(Math.random() * 250);
}
