// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { MemoryStore } = require('./store');
const { validatePositiveInteger, validatePositiveNumber } = require('./utils');

/**
 * Fixed Window rate limiter.
 *
 * Divides time into fixed-size windows. The counter resets at each window
 * boundary. Lightweight and fast, but can allow up to 2× the max rate at a
 * window boundary (requests at the end of one window + start of the next).
 *
 * Best for: high-throughput scenarios where slight boundary inaccuracy is
 * acceptable and memory/CPU efficiency is the priority.
 */
class FixedWindowLimiter {
  constructor(options = {}) {
    const { windowMs = 60000, max = 100, store = null } = options;

    validatePositiveNumber(windowMs, 'windowMs');
    validatePositiveInteger(max, 'max');

    this.windowMs = windowMs;
    this.max = max;
    this._store = store || new MemoryStore({ ttl: windowMs * 2, cleanupInterval: windowMs });
  }

  _windowKey(key, windowId) {
    return `${key}::${windowId}`;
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
    const windowId = Math.floor(now / this.windowMs);
    const windowStart = windowId * this.windowMs;
    const windowEnd = windowStart + this.windowMs;
    const storeKey = this._windowKey(key, windowId);
    const limit = this.max;
    const resetAfter = windowEnd - now;

    let data = this._store.get(storeKey) || { count: 0, windowStart };

    if (data.count + weight > this.max) {
      return {
        allowed: false,
        remaining: Math.max(0, this.max - data.count),
        resetAfter,
        retryAfter: resetAfter,
        total: data.count,
        limit,
      };
    }

    data.count += weight;
    this._store.set(storeKey, data);

    return {
      allowed: true,
      remaining: this.max - data.count,
      resetAfter,
      total: data.count,
      limit,
    };
  }

  /**
   * Inspect current usage without consuming quota.
   * @param {string} key
   */
  peek(key) {
    const now = Date.now();
    const windowId = Math.floor(now / this.windowMs);
    const storeKey = this._windowKey(key, windowId);
    const data = this._store.get(storeKey) || { count: 0 };
    return { count: data.count, remaining: Math.max(0, this.max - data.count), limit: this.max };
  }

  /** Reset quota for the current window for a specific key. */
  reset(key) {
    const windowId = Math.floor(Date.now() / this.windowMs);
    this._store.delete(this._windowKey(key, windowId));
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

module.exports = { FixedWindowLimiter };
