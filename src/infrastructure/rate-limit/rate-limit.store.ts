/**
 * Counter storage shared by every process. The default is Postgres
 * (`rate_limit_buckets`). A Redis store can replace it by providing another
 * class for RATE_LIMIT_STORE in RateLimitModule.
 */
export const RATE_LIMIT_STORE = Symbol('RATE_LIMIT_STORE');

export interface RateLimitCount {
  /** Count in the current window, after this call. */
  count: number;
  /** When the current window ends. */
  resetAt: Date;
}

export interface RateLimitStore {
  /** Adds one to `key` in the current window and returns the new count. */
  hit(key: string, windowMs: number, now?: Date): Promise<RateLimitCount>;
  /** Reads the current window's count without changing it. */
  peek(key: string, windowMs: number, now?: Date): Promise<RateLimitCount>;
  /** Removes every window of `key`. */
  reset(key: string): Promise<void>;
}
