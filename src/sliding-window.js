// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { MemoryStore } = require('./store');
const { validatePositiveInteger, validatePositiveNumber } = require('./utils');

/**
 * Sliding Window rate limiter.
 *
 * Tracks timestamps of individual requests. On each consume(), expired
 * entries (older than `windowMs`) are pruned before counting. This gives a
 * precise rolling view with no boundary artifacts.
 *
 * Best for: strict per-user API quotas where accuracy matters more than
 * memory efficiency at very high request volumes.
 */
class SlidingWindowLimiter {
  constructor(options = {}) {
    const { windowMs = 60000, max = 100, store = null } = options;

    validatePositiveNumber(windowMs, 'windowMs');
    validatePositiveInteger(max, 'max');

    this.windowMs = windowMs;
    this.max = max;
    this._store = store || new MemoryStore({ ttl: windowMs * 2, cleanupInterval: windowMs });
  }

  /**
   * Attempt to consume `weight` units of quota for the given key.
   * @param {string} key
   * @param {number} [weight=1]
   * @returns {import('../index').RateLimitResult}
   */
  consume(key, weight = 1) {
    if (typeof weight !== 'number' || weight <= 0) throw new RangeError('weight must be > 0');

    const now = Date.now();
    const windowStart = now - this.windowMs;
    const limit = this.max;

    let data = this._store.get(key) || { requests: [] };

    // Prune entries outside the current window
    data.requests = data.requests.filter(e => e.ts > windowStart);

    const currentCount = data.requests.reduce((sum, e) => sum + e.weight, 0);

    if (currentCount + weight <= this.max) {
      data.requests.push({ ts: now, weight });
      this._store.set(key, data);

      const newCount = currentCount + weight;
      const oldest = data.requests[0];
      const resetAfter = oldest ? this.windowMs - (now - oldest.ts) : this.windowMs;

      return {
        allowed: true,
        remaining: this.max - newCount,
        resetAfter: Math.max(0, resetAfter),
        total: newCount,
        limit,
      };
    }

    this._store.set(key, data);

    // Time until oldest entry falls out of the window, freeing quota
    const oldest = data.requests[0];
    const retryAfter = oldest ? this.windowMs - (now - oldest.ts) : this.windowMs;

    return {
      allowed: false,
      remaining: 0,
      resetAfter: Math.max(0, retryAfter),
      retryAfter: Math.max(0, retryAfter),
      total: currentCount,
      limit,
    };
  }

  /**
   * Inspect current usage without consuming quota.
   * @param {string} key
   */
  peek(key) {
    const now = Date.now();
    const windowStart = now - this.windowMs;
    const data = this._store.get(key) || { requests: [] };
    const active = data.requests.filter(e => e.ts > windowStart);
    const count = active.reduce((sum, e) => sum + e.weight, 0);
    return { count, remaining: Math.max(0, this.max - count), limit: this.max };
  }

  /** Reset quota for a specific key. */
  reset(key) {
    this._store.delete(key);
  }

  /** Reset all stored quota data. */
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

module.exports = { SlidingWindowLimiter };
