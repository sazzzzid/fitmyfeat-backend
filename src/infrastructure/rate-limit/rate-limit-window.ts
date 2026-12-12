/**
 * Fixed-window counting. A window of `windowMs` starts at a multiple of
 * `windowMs` since the Unix epoch, so every process computes the same
 * window for the same instant without coordinating.
 */
export interface RateWindow {
  start: Date;
  end: Date;
}

export function windowFor(now: Date, windowMs: number): RateWindow {
  if (!Number.isInteger(windowMs) || windowMs <= 0) {
    throw new Error('windowMs must be a positive integer');
  }
  const startMs = Math.floor(now.getTime() / windowMs) * windowMs;
  return { start: new Date(startMs), end: new Date(startMs + windowMs) };
}

/** Whole seconds until the window ends, at least 1, for the Retry-After header. */
export function retryAfterSeconds(now: Date, window: RateWindow): number {
  return Math.max(1, Math.ceil((window.end.getTime() - now.getTime()) / 1000));
}

/** A count over the limit is refused. A limit of 0 or less means off. */
export function isOverLimit(count: number, limit: number): boolean {
  return limit > 0 && count > limit;
}
