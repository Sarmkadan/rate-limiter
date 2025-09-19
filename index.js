// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { MemoryStore } = require('./src/store');
const { TokenBucketLimiter } = require('./src/token-bucket');
const { SlidingWindowLimiter } = require('./src/sliding-window');
const { FixedWindowLimiter } = require('./src/fixed-window');
const { createMiddleware } = require('./src/middleware');

/**
 * Drop-in Express/Connect middleware factory.
 *
 * @example
 * const { rateLimit } = require('@sarmkadan/rate-limiter');
 * app.use(rateLimit({ max: 100, windowMs: 60_000 }));
 */
const rateLimit = createMiddleware;

module.exports = {
  // Middleware factory (most common use case)
  rateLimit,
  createMiddleware,

  // Standalone limiters for programmatic use
  TokenBucketLimiter,
  SlidingWindowLimiter,
  FixedWindowLimiter,

  // Custom store
  MemoryStore,
};

// ESM-compatible interop
module.exports.default = module.exports;
