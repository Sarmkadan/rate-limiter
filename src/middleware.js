// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const { TokenBucketLimiter } = require('./token-bucket');
const { SlidingWindowLimiter } = require('./sliding-window');
const { FixedWindowLimiter } = require('./fixed-window');
const { getClientIp, safeSetHeader } = require('./utils');

const ALGORITHMS = {
  'token-bucket': TokenBucketLimiter,
  'sliding-window': SlidingWindowLimiter,
  'fixed-window': FixedWindowLimiter,
};

/**
 * Create an Express/Connect-compatible rate limiting middleware.
 *
 * @param {import('../index').MiddlewareOptions} options
 * @returns {import('../index').RateLimitMiddleware}
 *
 * @example
 * // Basic usage
 * app.use(rateLimit({ max: 100, windowMs: 60_000 }))
 *
 * @example
 * // Token bucket per-route
 * app.post('/upload', rateLimit({ algorithm: 'token-bucket', capacity: 5, refillRate: 1, refillInterval: 2000 }))
 */
function createMiddleware(options = {}) {
  const {
    algorithm = 'sliding-window',
    windowMs = 60000,
    max = 100,
    capacity = max,
    refillRate = 1,
    refillInterval = 1000,
    keyGenerator = (req) => getClientIp(req),
    skip = null,
    handler = null,
    message = 'Too many requests, please try again later.',
    statusCode = 429,
    headers = true,
    store = null,
    onLimitReached = null,
    requestPropertyName = 'rateLimit',
    weight = 1,
  } = options;

  if (!ALGORITHMS[algorithm]) {
    const valid = Object.keys(ALGORITHMS).join(', ');
    throw new Error(`Unknown algorithm "${algorithm}". Valid options: ${valid}`);
  }

  const limiterOptions = algorithm === 'token-bucket'
    ? { capacity, refillRate, refillInterval, store }
    : { windowMs, max, store };

  const limiter = new ALGORITHMS[algorithm](limiterOptions);
  const limit = algorithm === 'token-bucket' ? capacity : max;

  function applyHeaders(res, result) {
    if (!headers) return;
    safeSetHeader(res, 'X-RateLimit-Limit', limit);
    safeSetHeader(res, 'X-RateLimit-Remaining', Math.max(0, result.remaining));
    const resetEpoch = Math.ceil(Date.now() / 1000) + Math.ceil((result.resetAfter || 0) / 1000);
    safeSetHeader(res, 'X-RateLimit-Reset', resetEpoch);
    if (!result.allowed && result.retryAfter != null && isFinite(result.retryAfter)) {
      safeSetHeader(res, 'Retry-After', Math.ceil(result.retryAfter / 1000));
    }
  }

  function sendRejection(req, res, next, result) {
    applyHeaders(res, result);

    if (typeof onLimitReached === 'function') {
      onLimitReached(req, res, options);
    }

    if (typeof handler === 'function') {
      return handler(req, res, next, options);
    }

    if (typeof res.status === 'function') {
      res.status(statusCode);
    } else {
      res.statusCode = statusCode;
    }

    const body = typeof message === 'function'
      ? message(req, res, options)
      : { statusCode, message };

    if (typeof res.json === 'function') {
      return res.json(body);
    }

    safeSetHeader(res, 'Content-Type', 'application/json');
    return res.end(JSON.stringify(body));
  }

  function middleware(req, res, next) {
    if (typeof skip === 'function' && skip(req, res)) {
      return next();
    }

    const key = typeof keyGenerator === 'function'
      ? String(keyGenerator(req, res))
      : String(keyGenerator);

    const requestWeight = typeof weight === 'function' ? weight(req, res) : weight;
    const result = limiter.consume(key, requestWeight);

    req[requestPropertyName] = {
      limit,
      remaining: result.remaining,
      resetAfter: result.resetAfter,
      allowed: result.allowed,
    };

    if (!result.allowed) {
      return sendRejection(req, res, next, result);
    }

    applyHeaders(res, result);
    return next();
  }

  middleware.limiter = limiter;
  middleware.resetKey = (key) => limiter.reset(key);
  middleware.resetAll = () => limiter.resetAll();

  return middleware;
}

module.exports = { createMiddleware };
