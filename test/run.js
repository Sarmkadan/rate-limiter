// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

const {
  MemoryStore,
  TokenBucketLimiter,
  SlidingWindowLimiter,
  FixedWindowLimiter,
  createMiddleware,
} = require('..');

let passed = 0;
let failed = 0;

function assert(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ ${label}`);
    failed++;
  }
}

function section(name) {
  console.log(`\n${name}`);
}

// ---------------------------------------------------------------------------
// MemoryStore
// ---------------------------------------------------------------------------
section('MemoryStore');

const store = new MemoryStore({ ttl: 100 });
store.set('a', 42);
assert(store.get('a') === 42, 'get returns stored value');
assert(store.has('a'), 'has returns true for existing key');
store.delete('a');
assert(store.get('a') === undefined, 'get returns undefined after delete');
assert(store.size === 0, 'size is 0 after delete');

const ttlStore = new MemoryStore({ ttl: 50 });
ttlStore.set('x', 'hello');
assert(ttlStore.get('x') === 'hello', 'TTL store: value readable before expiry');
setTimeout(() => {
  assert(ttlStore.get('x') === undefined, 'TTL store: value expired after ttl');
  ttlStore.destroy();
  runRemainingTests();
}, 60);

function runRemainingTests() {
  // -------------------------------------------------------------------------
  // SlidingWindowLimiter
  // -------------------------------------------------------------------------
  section('SlidingWindowLimiter');

  const sw = new SlidingWindowLimiter({ windowMs: 500, max: 3 });

  const r1 = sw.consume('u1');
  assert(r1.allowed === true, 'allows first request');
  assert(r1.remaining === 2, 'remaining decrements correctly');
  assert(r1.limit === 3, 'limit is correct');

  sw.consume('u1');
  sw.consume('u1');
  const r4 = sw.consume('u1');
  assert(r4.allowed === false, 'blocks 4th request');
  assert(r4.remaining === 0, 'remaining is 0 when blocked');
  assert(typeof r4.retryAfter === 'number' && r4.retryAfter > 0, 'retryAfter is positive');

  // Different key is independent
  const r2 = sw.consume('u2');
  assert(r2.allowed === true, 'separate key is independent');

  // peek
  const peek = sw.peek('u1');
  assert(peek.count === 3, 'peek returns correct count');
  assert(peek.remaining === 0, 'peek remaining is 0 at limit');

  // reset
  sw.reset('u1');
  const after = sw.peek('u1');
  assert(after.count === 0, 'reset clears key count');

  // weighted consume
  const sw2 = new SlidingWindowLimiter({ windowMs: 1000, max: 10 });
  const w1 = sw2.consume('key', 5);
  assert(w1.allowed === true && w1.remaining === 5, 'weighted consume works');
  const w2 = sw2.consume('key', 6);
  assert(w2.allowed === false, 'weighted: blocks when weight exceeds remaining');

  sw.destroy();
  sw2.destroy();

  // -------------------------------------------------------------------------
  // TokenBucketLimiter
  // -------------------------------------------------------------------------
  section('TokenBucketLimiter');

  const tb = new TokenBucketLimiter({ capacity: 5, refillRate: 1, refillInterval: 200 });

  const t1 = tb.consume('client1', 3);
  assert(t1.allowed === true, 'allows consume within capacity');
  assert(t1.remaining === 2, 'remaining is capacity - consumed');

  const t2 = tb.consume('client1', 3);
  assert(t2.allowed === false, 'blocks when tokens exhausted');
  assert(typeof t2.retryAfter === 'number' && t2.retryAfter > 0, 'retryAfter set when blocked');

  // Requesting more than capacity always fails
  const t3 = tb.consume('client2', 999);
  assert(t3.allowed === false, 'rejects request > capacity');

  const peekTb = tb.peek('client1');
  assert(peekTb.capacity === 5, 'peek returns capacity');
  assert(typeof peekTb.tokens === 'number', 'peek returns token count');

  tb.reset('client1');
  const afterReset = tb.peek('client1');
  assert(afterReset.tokens === 5, 'reset restores full bucket');

  // Test refill after interval
  const tbFast = new TokenBucketLimiter({ capacity: 3, refillRate: 3, refillInterval: 100 });
  tbFast.consume('k', 3); // drain
  setTimeout(() => {
    const refilled = tbFast.consume('k', 1);
    assert(refilled.allowed === true, 'tokens refill after interval');
    tbFast.destroy();
    tb.destroy();

    // -----------------------------------------------------------------------
    // FixedWindowLimiter
    // -----------------------------------------------------------------------
    section('FixedWindowLimiter');

    const fw = new FixedWindowLimiter({ windowMs: 1000, max: 3 });

    const f1 = fw.consume('ip1');
    assert(f1.allowed === true, 'allows first request');
    assert(f1.remaining === 2, 'remaining correct');

    fw.consume('ip1');
    fw.consume('ip1');
    const f4 = fw.consume('ip1');
    assert(f4.allowed === false, 'blocks beyond max');
    assert(typeof f4.retryAfter === 'number', 'retryAfter provided');

    const fPeek = fw.peek('ip1');
    assert(fPeek.count === 3, 'peek shows correct count');

    fw.reset('ip1');
    const fAfter = fw.peek('ip1');
    assert(fAfter.count === 0, 'reset clears fixed window');

    fw.destroy();

    // -----------------------------------------------------------------------
    // Middleware
    // -----------------------------------------------------------------------
    section('createMiddleware');

    let mw = createMiddleware({ max: 2, windowMs: 1000, algorithm: 'sliding-window' });
    assert(typeof mw === 'function', 'returns a function');
    assert(typeof mw.resetKey === 'function', 'has resetKey');
    assert(typeof mw.resetAll === 'function', 'has resetAll');

    // Mock req/res/next
    function mockReq(ip = '1.2.3.4') {
      return { ip, headers: {}, socket: { remoteAddress: ip }, rateLimit: null };
    }
    function mockRes() {
      const headers = {};
      let status = 200;
      let body = null;
      return {
        statusCode: 200,
        status(s) { status = s; return this; },
        setHeader(k, v) { headers[k] = v; },
        json(b) { body = b; },
        end(b) { body = b; },
        _status() { return status; },
        _headers() { return headers; },
        _body() { return body; },
      };
    }

    let nextCalled = 0;
    const next = () => nextCalled++;

    const req1 = mockReq(); const res1 = mockRes();
    mw(req1, res1, next);
    assert(nextCalled === 1, 'middleware calls next when allowed');
    assert(req1.rateLimit && req1.rateLimit.allowed === true, 'req.rateLimit.allowed is true');
    assert(res1._headers()['X-RateLimit-Limit'] === 2, 'X-RateLimit-Limit header set');

    const req2 = mockReq(); const res2 = mockRes();
    mw(req2, res2, next);

    const req3 = mockReq(); const res3 = mockRes();
    mw(req3, res3, next);
    assert(nextCalled === 2, 'middleware does not call next when blocked');
    assert(res3._status() === 429, 'returns 429 on limit exceeded');
    assert(res3._headers()['Retry-After'] != null, 'Retry-After header set on rejection');

    // token-bucket middleware
    const tbMw = createMiddleware({ algorithm: 'token-bucket', capacity: 2, refillRate: 1, refillInterval: 1000 });
    const tbReq = mockReq('5.5.5.5'); const tbRes = mockRes();
    let tbNext = 0;
    tbMw(tbReq, tbRes, () => tbNext++);
    assert(tbNext === 1, 'token-bucket middleware: allows within capacity');

    // skip option
    const skippable = createMiddleware({ max: 1, windowMs: 1000, skip: () => true });
    const sReq = mockReq('9.9.9.9'); const sRes = mockRes();
    let sNext = 0;
    skippable(sReq, sRes, () => sNext++);
    skippable(sReq, sRes, () => sNext++);
    assert(sNext === 2, 'skip: always calls next when skip returns true');

    // resetKey
    mw.resetKey('1.2.3.4');
    nextCalled = 0;
    const rReq = mockReq(); const rRes = mockRes();
    mw(rReq, rRes, () => nextCalled++);
    assert(nextCalled === 1, 'resetKey: allows again after reset');

    // -----------------------------------------------------------------------
    // Results
    // -----------------------------------------------------------------------
    console.log(`\n${'─'.repeat(40)}`);
    console.log(`Results: ${passed} passed, ${failed} failed`);

    if (failed > 0) {
      process.exit(1);
    }
  }, 150);
}
