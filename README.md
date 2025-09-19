# @sarmkadan/rate-limiter

Token bucket and sliding window rate limiter — in-memory, per-key, middleware-ready.

- **Zero dependencies** — pure Node.js
- **Three algorithms** — token bucket, sliding window, fixed window
- **Express middleware** — drop-in with sensible defaults
- **Per-key limiting** — by IP, user ID, API key, or any string
- **TypeScript** — full type definitions included

## Install

```bash
npm install @sarmkadan/rate-limiter
```

## Quick Start

```js
const express = require('express');
const { rateLimit } = require('@sarmkadan/rate-limiter');

const app = express();

// 100 requests per minute per IP (sliding window)
app.use(rateLimit({ max: 100, windowMs: 60_000 }));

app.get('/', (req, res) => res.json({ ok: true }));
app.listen(3000);
```

---

## Algorithms

### Sliding Window *(default)*

Tracks a rolling window of request timestamps. No boundary artifacts — the most accurate algorithm.

```js
const { SlidingWindowLimiter } = require('@sarmkadan/rate-limiter');

const limiter = new SlidingWindowLimiter({ windowMs: 60_000, max: 100 });

const result = limiter.consume('user:42');
console.log(result);
// { allowed: true, remaining: 99, resetAfter: 60000, total: 1, limit: 100 }
```

### Token Bucket

Tokens refill at a fixed rate. Allows controlled bursts up to `capacity`, then enforces the refill rate. Ideal for APIs that should tolerate sudden spikes.

```js
const { TokenBucketLimiter } = require('@sarmkadan/rate-limiter');

// 10 token capacity, refills 1 token every 2 seconds
const limiter = new TokenBucketLimiter({
  capacity: 10,
  refillRate: 1,
  refillInterval: 2000,
});

const result = limiter.consume('api-key:abc', 3); // consume 3 tokens
console.log(result);
// { allowed: true, remaining: 7, resetAfter: 14000, limit: 10 }
```

### Fixed Window

Counts requests within fixed time slots. The simplest and most memory-efficient algorithm. Note: allows up to 2× `max` at window boundaries.

```js
const { FixedWindowLimiter } = require('@sarmkadan/rate-limiter');

const limiter = new FixedWindowLimiter({ windowMs: 60_000, max: 100 });

const result = limiter.consume('ip:127.0.0.1');
console.log(result);
// { allowed: true, remaining: 99, resetAfter: 58432, total: 1, limit: 100 }
```

---

## Express Middleware

### `rateLimit(options)` / `createMiddleware(options)`

Both names are identical exports — use whichever reads better in context.

```js
const { rateLimit } = require('@sarmkadan/rate-limiter');

// Attach rate-limit info to req.rateLimit
app.use(rateLimit({ max: 100, windowMs: 60_000 }));

app.get('/status', (req, res) => {
  res.json({ rateLimit: req.rateLimit });
});
```

### Response headers

When `headers: true` (default), the middleware sets:

| Header | Description |
|---|---|
| `X-RateLimit-Limit` | Configured maximum |
| `X-RateLimit-Remaining` | Remaining quota |
| `X-RateLimit-Reset` | Unix timestamp when quota resets |
| `Retry-After` | Seconds to wait (only on 429 responses) |

---

## API Reference

### Middleware options

| Option | Type | Default | Description |
|---|---|---|---|
| `algorithm` | `string` | `'sliding-window'` | `'sliding-window'`, `'token-bucket'`, or `'fixed-window'` |
| `windowMs` | `number` | `60000` | Window duration in ms (sliding/fixed window) |
| `max` | `number` | `100` | Max requests per window (sliding/fixed window) |
| `capacity` | `number` | `max` | Bucket capacity (token bucket) |
| `refillRate` | `number` | `1` | Tokens added per refill cycle (token bucket) |
| `refillInterval` | `number` | `1000` | Refill cycle in ms (token bucket) |
| `keyGenerator` | `function` | client IP | `(req, res) => string` |
| `skip` | `function` | `null` | `(req, res) => boolean` — bypass limiting when true |
| `weight` | `number\|function` | `1` | Cost per request; or `(req, res) => number` |
| `handler` | `function` | `null` | Custom rejection handler `(req, res, next, opts)` |
| `message` | `string\|function` | `'Too many requests…'` | Rejection body or factory |
| `statusCode` | `number` | `429` | HTTP status when rejected |
| `headers` | `boolean` | `true` | Emit rate-limit headers |
| `onLimitReached` | `function` | `null` | Called on rejection before response |
| `requestPropertyName` | `string` | `'rateLimit'` | `req` property holding current limit info |
| `store` | `MemoryStore` | auto | Custom store instance |

### Limiter instance API

All three limiter classes share the same interface:

```ts
limiter.consume(key: string, weight?: number): RateLimitResult
limiter.peek(key: string): { count|tokens, remaining, limit|capacity }
limiter.reset(key: string): void
limiter.resetAll(): void
limiter.getStore(): MemoryStore
limiter.destroy(): void
```

### `RateLimitResult`

```ts
{
  allowed: boolean;
  remaining: number;    // quota left this window / tokens left in bucket
  resetAfter: number;   // ms until quota fully resets
  retryAfter?: number;  // ms to wait before retrying (when allowed=false)
  total?: number;       // requests counted this window (sliding/fixed)
  limit: number;        // configured max/capacity
}
```

### `MemoryStore`

```ts
new MemoryStore({ ttl?: number, autoCleanup?: boolean, cleanupInterval?: number })

store.get(key)
store.set(key, value)
store.delete(key)
store.has(key)
store.clear()
store.size          // readonly
store.keys()
store.entries()
store.destroy()     // stops cleanup timer
```

---

## Advanced Usage

### Per-route limiting

```js
const apiLimit   = rateLimit({ max: 200, windowMs: 60_000 });
const loginLimit = rateLimit({ max: 10,  windowMs: 60_000 });
const uploadLimit = rateLimit({
  algorithm: 'token-bucket',
  capacity: 5,
  refillRate: 1,
  refillInterval: 3000,
});

app.use('/api', apiLimit);
app.post('/auth/login', loginLimit);
app.post('/upload', uploadLimit);
```

### Key by user ID (authenticated routes)

```js
app.use(
  '/api',
  authenticate,
  rateLimit({
    max: 1000,
    windowMs: 60_000,
    keyGenerator: (req) => `user:${req.user.id}`,
  })
);
```

### Skip internal traffic

```js
app.use(
  rateLimit({
    max: 100,
    windowMs: 60_000,
    skip: (req) => req.ip === '127.0.0.1' || req.headers['x-internal'] === 'true',
  })
);
```

### Weight by request cost

```js
app.use(
  rateLimit({
    max: 100,
    windowMs: 60_000,
    weight: (req) => {
      if (req.path.startsWith('/search')) return 5;
      if (req.path.startsWith('/export')) return 10;
      return 1;
    },
  })
);
```

### Custom rejection response

```js
app.use(
  rateLimit({
    max: 100,
    windowMs: 60_000,
    handler: (req, res) => {
      res.status(429).json({
        error: 'rate_limit_exceeded',
        message: 'Slow down — try again shortly.',
        retryAfter: res.getHeader('Retry-After'),
      });
    },
  })
);
```

### Programmatic reset

```js
const limiter = rateLimit({ max: 100, windowMs: 60_000 });
app.use(limiter);

// Admin endpoint: lift the limit for an IP
app.delete('/admin/rate-limit/:ip', (req, res) => {
  limiter.resetKey(req.params.ip);
  res.json({ ok: true });
});
```

### Standalone (without Express)

```js
const { SlidingWindowLimiter } = require('@sarmkadan/rate-limiter');

const limiter = new SlidingWindowLimiter({ windowMs: 60_000, max: 10 });

function handleRequest(userId) {
  const result = limiter.consume(`user:${userId}`);
  if (!result.allowed) {
    throw new Error(`Rate limited. Retry in ${result.retryAfter}ms`);
  }
  return processRequest(userId);
}
```

### TypeScript

```ts
import { rateLimit, TokenBucketLimiter, MiddlewareOptions } from '@sarmkadan/rate-limiter';

const opts: MiddlewareOptions = {
  algorithm: 'sliding-window',
  max: 100,
  windowMs: 60_000,
  keyGenerator: (req) => req.user?.id ?? req.ip,
};

app.use(rateLimit(opts));
```

---

## Choosing an Algorithm

| | Token Bucket | Sliding Window | Fixed Window |
|---|---|---|---|
| **Burst tolerance** | Yes (up to capacity) | No | No |
| **Accuracy** | High | Highest | Medium |
| **Memory per key** | O(1) | O(requests in window) | O(1) |
| **Use when** | APIs with burst tolerance | Strict per-user quotas | High throughput, low memory |

---

## License

MIT © [Vladyslav Zaiets](https://sarmkadan.com)
