interface Window {
  failures: number;
  resetAt: number;
}

/**
 * Counts failed attempts per key inside a fixed time window and blocks the key once the limit
 * is reached. State lives in process memory: fine for a single instance, use Redis when scaling out.
 */
export class FailedAttemptLimiter {
  readonly #windows = new Map<string, Window>();

  constructor(
    private readonly maxFailures: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
    private readonly maxKeys = 10_000,
  ) {}

  /** Seconds the key still has to wait, or 0 when it may try again. */
  retryAfterSeconds(key: string): number {
    const window = this.#active(key);
    if (!window || window.failures < this.maxFailures) return 0;
    return Math.max(1, Math.ceil((window.resetAt - this.now()) / 1000));
  }

  recordFailure(key: string): void {
    const window = this.#active(key);
    if (window) {
      window.failures += 1;
      return;
    }
    if (this.#windows.size >= this.maxKeys) this.#evictExpired();
    this.#windows.set(key, { failures: 1, resetAt: this.now() + this.windowMs });
  }

  reset(key: string): void {
    this.#windows.delete(key);
  }

  get trackedKeys(): number {
    return this.#windows.size;
  }

  #active(key: string): Window | undefined {
    const window = this.#windows.get(key);
    if (window && window.resetAt <= this.now()) {
      this.#windows.delete(key);
      return undefined;
    }
    return window;
  }

  #evictExpired(): void {
    const now = this.now();
    for (const [key, window] of this.#windows) {
      if (window.resetAt <= now) this.#windows.delete(key);
    }
  }
}
