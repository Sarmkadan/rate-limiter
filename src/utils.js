// =============================================================================
// Author: Vladyslav Zaiets | https://sarmkadan.com
// CTO & Software Architect
// =============================================================================

'use strict';

function getClientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (forwarded) return forwarded.split(',')[0].trim();

  return (
    (req.headers && req.headers['x-real-ip']) ||
    (req.socket && req.socket.remoteAddress) ||
    req.ip ||
    'unknown'
  );
}

function validatePositiveInteger(value, name) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive integer, got: ${value}`);
  }
}

function validatePositiveNumber(value, name) {
  if (typeof value !== 'number' || isNaN(value) || value <= 0) {
    throw new TypeError(`${name} must be a positive number, got: ${value}`);
  }
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  if (ms < 3600000) return `${(ms / 60000).toFixed(1)}m`;
  return `${(ms / 3600000).toFixed(1)}h`;
}

function safeSetHeader(res, name, value) {
  if (res.headersSent) return;
  if (typeof res.setHeader === 'function') {
    res.setHeader(name, value);
  } else if (res.set) {
    res.set(name, value);
  }
}

module.exports = {
  getClientIp,
  validatePositiveInteger,
  validatePositiveNumber,
  formatDuration,
  safeSetHeader,
};
