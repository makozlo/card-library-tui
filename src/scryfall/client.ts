export class ScryfallError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "ScryfallError";
    this.status = status;
  }
}

export class NotFoundError extends ScryfallError {
  constructor(message = "Card not found") {
    super(message, 404);
    this.name = "NotFoundError";
  }
}

export class RateLimitedError extends ScryfallError {
  constructor(message = "Rate limited by Scryfall") {
    super(message, 429);
    this.name = "RateLimitedError";
  }
}

export interface ScryfallClientOptions {
  fetch?: typeof fetch;
  baseUrl?: string;
  userAgent?: string;
  minIntervalMs?: number;
  maxRetries?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Minimal Scryfall HTTP client. Enforces the API's rules in one place:
 * required headers, a minimum interval between requests, and typed errors.
 * All timing/IO is injectable so it can be unit-tested deterministically.
 */
export class ScryfallClient {
  private readonly fetchFn: typeof fetch;
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;

  /** Timestamp of the last request; -Infinity so the first request never waits. */
  private lastRequestAt = Number.NEGATIVE_INFINITY;
  /** Serializes requests so throttling holds even under concurrent callers. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: ScryfallClientOptions = {}) {
    this.fetchFn = options.fetch ?? fetch;
    this.baseUrl = options.baseUrl ?? "https://api.scryfall.com";
    this.userAgent = options.userAgent ?? "card-library-tui/0.1";
    this.minIntervalMs = options.minIntervalMs ?? 100;
    this.maxRetries = options.maxRetries ?? 1;
    this.now = options.now ?? (() => Date.now());
    this.sleep =
      options.sleep ??
      ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  async request<T>(path: string): Promise<T> {
    // Serialize requests so throttling holds even under concurrent callers.
    const run = this.queue.then(() => this.doRequest<T>(path, 0));
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async doRequest<T>(path: string, attempt: number): Promise<T> {
    // Throttle every actual outbound request — including retries — so the
    // minimum interval holds between real fetches, not just between callers.
    const wait = this.minIntervalMs - (this.now() - this.lastRequestAt);
    if (wait > 0) await this.sleep(wait);
    this.lastRequestAt = this.now();

    const res = await this.fetchFn(`${this.baseUrl}${path}`, {
      headers: { "User-Agent": this.userAgent, Accept: "application/json" },
    });

    if (res.status === 404) throw new NotFoundError();
    if (res.status === 429) {
      if (attempt < this.maxRetries) {
        return this.doRequest<T>(path, attempt + 1);
      }
      throw new RateLimitedError();
    }
    if (!res.ok)
      throw new ScryfallError(
        `Scryfall request failed (${res.status})`,
        res.status,
      );

    return (await res.json()) as T;
  }
}
