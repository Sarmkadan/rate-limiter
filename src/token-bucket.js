// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { MemoryStore } = require('./store');
const { validatePositiveInteger, validatePositiveNumber } = require('./utils');

/**
 * Token Bucket rate limiter.
 *
 * Tokens are added at `refillRate` per `refillInterval`. Each consume() call
 * removes tokens from the bucket. When the bucket is empty, requests are
 * rejected until enough tokens accumulate.
 *
 * Best for: bursty workloads — allows short bursts up to `capacity` then
 * smooths traffic to the refill rate.
 */
class TokenBucketLimiter {
  constructor(options = {}) {
    const {
      capacity = 10,
      refillRate = 1,
      refillInterval = 1000,
      store = null,
    } = options;

    validatePositiveInteger(capacity, 'capacity');
    validatePositiveNumber(refillRate, 'refillRate');
    validatePositiveNumber(refillInterval, 'refillInterval');

    this.capacity = capacity;
    this.refillRate = refillRate;
    this.refillInterval = refillInterval;

    const ttl = Math.ceil((capacity / refillRate) * refillInterval * 10);
    this._store = store || new MemoryStore({ ttl, cleanupInterval: ttl });
  }

  _initBucket() {
    return { tokens: this.capacity, lastRefill: Date.now() };
  }

  _refill(bucket) {
    const now = Date.now();
    const elapsed = now - bucket.lastRefill;

    if (elapsed >= this.refillInterval) {
      const intervals = Math.floor(elapsed / this.refillInterval);
      bucket.tokens = Math.min(this.capacity, bucket.tokens + intervals * this.refillRate);
      bucket.lastRefill += intervals * this.refillInterval;
    }

    return bucket;
  }

  _msUntilTokens(bucket, needed) {
    const deficit = needed - bucket.tokens;
    if (deficit <= 0) return 0;
    return Math.ceil((deficit / this.refillRate) * this.refillInterval);
  }

  /**
   * Attempt to consume `tokens` tokens for the given key.
   * @param {string} key - Per-client identifier (e.g. IP address)
   * @param {number} [tokens=1] - Number of tokens to consume
   * @returns {import('../index').RateLimitResult}
   */
  consume(key, tokens = 1) {
    if (typeof tokens !== 'number' || tokens <= 0) throw new RangeError('tokens must be > 0');

    if (tokens > this.capacity) {
      return {
        allowed: false,
        remaining: 0,
        resetAfter: Infinity,
        retryAfter: Infinity,
        limit: this.capacity,
      };
    }

    let bucket = this._store.get(key) || this._initBucket();
    bucket = this._refill(bucket);

    const limit = this.capacity;

    if (bucket.tokens >= tokens) {
      bucket.tokens -= tokens;
      this._store.set(key, bucket);

      const deficit = this.capacity - bucket.tokens;
      const resetAfter = deficit > 0
        ? Math.ceil((deficit / this.refillRate) * this.refillInterval)
        : 0;

      return {
        allowed: true,
        remaining: Math.floor(bucket.tokens),
        resetAfter,
        limit,
      };
    }

    this._store.set(key, bucket);

    return {
      allowed: false,
      remaining: Math.floor(bucket.tokens),
      resetAfter: this._msUntilTokens(bucket, this.capacity),
      retryAfter: this._msUntilTokens(bucket, tokens),
      limit,
    };
  }

  /**
   * Inspect current bucket state without consuming tokens.
   * @param {string} key
   */
  peek(key) {
    let bucket = this._store.get(key) || this._initBucket();
    bucket = this._refill(bucket);
    return { tokens: Math.floor(bucket.tokens), capacity: this.capacity };
  }

  /** Reset the bucket for a specific key. */
  reset(key) {
    this._store.delete(key);
  }

  /** Reset all buckets. */
  resetAll() {
    this._store.clear();
  }

  getStore() {
    return this._store;
  }

  destroy() {
    if (this._store && typeof this._store.destroy === 'function') {
      this._store.destroy();
    }
  }
}

module.exports = { TokenBucketLimiter };
