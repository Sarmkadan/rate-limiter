// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

export interface RateLimitResult {
  /** Whether the request is allowed. */
  allowed: boolean;
  /** Remaining quota in this window / bucket. */
  remaining: number;
  /** Milliseconds until the quota fully resets. */
  resetAfter: number;
  /** Milliseconds to wait before retrying (only set when `allowed` is false). */
  retryAfter?: number;
  /** Total consumed in this window (sliding/fixed window only). */
  total?: number;
  /** Configured limit. */
  limit: number;
}

// ---------------------------------------------------------------------------
// MemoryStore
// ---------------------------------------------------------------------------

export interface StoreOptions {
  /** Time-to-live in ms for stored entries (0 = no expiry). */
  ttl?: number;
  /** Whether to run periodic cleanup. Default: true when ttl > 0. */
  autoCleanup?: boolean;
  /** How often to run cleanup (ms). Default: 300 000. */
  cleanupInterval?: number;
}

export declare class MemoryStore {
  constructor(options?: StoreOptions);
  get(key: string): any;
  set(key: string, value: any): void;
  delete(key: string): boolean;
  has(key: string): boolean;
  clear(): void;
  readonly size: number;
  keys(): IterableIterator<string>;
  entries(): Array<[string, any]>;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// TokenBucketLimiter
// ---------------------------------------------------------------------------

export interface TokenBucketOptions {
  /** Maximum token capacity. Default: 10. */
  capacity?: number;
  /** Tokens added per refill cycle. Default: 1. */
  refillRate?: number;
  /** Refill cycle duration in ms. Default: 1000. */
  refillInterval?: number;
  /** Custom backing store. */
  store?: MemoryStore;
}

export declare class TokenBucketLimiter {
  readonly capacity: number;
  readonly refillRate: number;
  readonly refillInterval: number;

  constructor(options?: TokenBucketOptions);

  consume(key: string, tokens?: number): RateLimitResult;
  peek(key: string): { tokens: number; capacity: number };
  reset(key: string): void;
  resetAll(): void;
  getStore(): MemoryStore;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// SlidingWindowLimiter
// ---------------------------------------------------------------------------

export interface WindowOptions {
  /** Window duration in ms. Default: 60 000. */
  windowMs?: number;
  /** Max allowed requests per window. Default: 100. */
  max?: number;
  /** Custom backing store. */
  store?: MemoryStore;
}

export declare class SlidingWindowLimiter {
  readonly windowMs: number;
  readonly max: number;

  constructor(options?: WindowOptions);

  consume(key: string, weight?: number): RateLimitResult;
  peek(key: string): { count: number; remaining: number; limit: number };
  reset(key: string): void;
  resetAll(): void;
  getStore(): MemoryStore;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// FixedWindowLimiter
// ---------------------------------------------------------------------------

export declare class FixedWindowLimiter {
  readonly windowMs: number;
  readonly max: number;

  constructor(options?: WindowOptions);

  consume(key: string, weight?: number): RateLimitResult;
  peek(key: string): { count: number; remaining: number; limit: number };
  reset(key: string): void;
  resetAll(): void;
  getStore(): MemoryStore;
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

export type Algorithm = 'token-bucket' | 'sliding-window' | 'fixed-window';

export interface MiddlewareOptions {
  /** Rate limiting algorithm. Default: 'sliding-window'. */
  algorithm?: Algorithm;

  // --- Sliding / fixed window ---
  /** Window duration in ms. Default: 60 000. */
  windowMs?: number;
  /** Max requests per window. Default: 100. */
  max?: number;

  // --- Token bucket ---
  /** Bucket capacity. Defaults to `max`. */
  capacity?: number;
  /** Tokens added per refill cycle. Default: 1. */
  refillRate?: number;
  /** Refill cycle duration in ms. Default: 1000. */
  refillInterval?: number;

  // --- Key generation ---
  /** Function to derive a rate-limit key from the request. Default: client IP. */
  keyGenerator?: (req: any, res: any) => string;

  // --- Skip / weight ---
  /** Return true to bypass rate limiting for a request. */
  skip?: (req: any, res: any) => boolean;
  /** Cost of each request. Can be a static number or a per-request function. Default: 1. */
  weight?: number | ((req: any, res: any) => number);

  // --- Rejection behavior ---
  /** Custom rejection handler. Overrides `message`/`statusCode`. */
  handler?: (req: any, res: any, next: (...args: any[]) => void, options: MiddlewareOptions) => void;
  /** Response body or factory function when limit is exceeded. */
  message?: string | ((req: any, res: any, options: MiddlewareOptions) => any);
  /** HTTP status code for rejected requests. Default: 429. */
  statusCode?: number;

  // --- Headers ---
  /** Emit X-RateLimit-* and Retry-After headers. Default: true. */
  headers?: boolean;

  // --- Hooks ---
  /** Called when a request is rejected (before sending the response). */
  onLimitReached?: (req: any, res: any, options: MiddlewareOptions) => void;

  // --- Misc ---
  /** Property name attached to `req` with current rate-limit info. Default: 'rateLimit'. */
  requestPropertyName?: string;
  /** Custom backing store. */
  store?: MemoryStore;
}

export interface RateLimitMiddleware {
  (req: any, res: any, next: (...args: any[]) => void): void;
  /** The underlying limiter instance. */
  limiter: TokenBucketLimiter | SlidingWindowLimiter | FixedWindowLimiter;
  /** Manually reset quota for a key. */
  resetKey(key: string): void;
  /** Reset all quota data. */
  resetAll(): void;
}

export declare function createMiddleware(options?: MiddlewareOptions): RateLimitMiddleware;
export declare function rateLimit(options?: MiddlewareOptions): RateLimitMiddleware;

declare const _default: {
  rateLimit: typeof rateLimit;
  createMiddleware: typeof createMiddleware;
  TokenBucketLimiter: typeof TokenBucketLimiter;
  SlidingWindowLimiter: typeof SlidingWindowLimiter;
  FixedWindowLimiter: typeof FixedWindowLimiter;
  MemoryStore: typeof MemoryStore;
};

export default _default;
