// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

class MemoryStore {
  constructor(options = {}) {
    this._data = new Map();
    this._ttl = options.ttl || 0;
    this._cleanupIntervalMs = options.cleanupInterval || 300000;
    this._timer = null;

    if (this._ttl > 0 && options.autoCleanup !== false) {
      this._startCleanup();
    }
  }

  _startCleanup() {
    this._timer = setInterval(() => this._evict(), this._cleanupIntervalMs);
    if (this._timer.unref) this._timer.unref();
  }

  _evict() {
    if (this._ttl === 0) return;
    const cutoff = Date.now() - this._ttl;
    for (const [key, entry] of this._data) {
      if (entry._ts < cutoff) this._data.delete(key);
    }
  }

  _isExpired(entry) {
    return this._ttl > 0 && Date.now() - entry._ts > this._ttl;
  }

  get(key) {
    const entry = this._data.get(key);
    if (!entry) return undefined;
    if (this._isExpired(entry)) {
      this._data.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value) {
    this._data.set(key, { value, _ts: Date.now() });
  }

  delete(key) {
    return this._data.delete(key);
  }

  has(key) {
    const entry = this._data.get(key);
    if (!entry) return false;
    if (this._isExpired(entry)) {
      this._data.delete(key);
      return false;
    }
    return true;
  }

  clear() {
    this._data.clear();
  }

  get size() {
    return this._data.size;
  }

  keys() {
    return this._data.keys();
  }

  entries() {
    const result = [];
    for (const [key, entry] of this._data) {
      if (!this._isExpired(entry)) result.push([key, entry.value]);
    }
    return result;
  }

  destroy() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this._data.clear();
  }
}

module.exports = { MemoryStore };
