// Tests for lib/security.js — headers and the /api/plan rate limit.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { securityHeaders, planRateLimited, resetRateLimit, PLAN_LIMIT } = require('../lib/security');

test('security headers: HTML pages get the full CSP with Google Fonts allowed', () => {
  const h = securityHeaders(true);
  assert.equal(h['X-Content-Type-Options'], 'nosniff');
  assert.equal(h['X-Frame-Options'], 'DENY');
  assert.equal(h['Referrer-Policy'], 'no-referrer');
  assert.equal(h['Cross-Origin-Opener-Policy'], 'same-origin');
  assert.match(h['Content-Security-Policy'], /fonts\.googleapis\.com/);
  assert.match(h['Content-Security-Policy'], /fonts\.gstatic\.com/);
  assert.match(h['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(h['Permissions-Policy'], /geolocation=\(self\)/);
  assert.match(h['Permissions-Policy'], /camera=\(\)/);
});

test('security headers: API JSON gets a locked-down CSP, no fonts or scripts', () => {
  const h = securityHeaders(false);
  assert.equal(h['Content-Security-Policy'], "default-src 'none'; frame-ancestors 'none'");
  assert.equal(h['X-Frame-Options'], 'DENY');
});

test('security headers: HTML and JSON headers do not leak into each other', () => {
  assert.notEqual(securityHeaders(true)['Content-Security-Policy'], securityHeaders(false)['Content-Security-Policy']);
  // Mutating one result must not mutate the next call's headers.
  const a = securityHeaders(true);
  a['X-Frame-Options'] = 'CHANGED';
  assert.equal(securityHeaders(true)['X-Frame-Options'], 'DENY');
});

test('rate limit: the limit is 30 plans per IP per minute', () => {
  assert.equal(PLAN_LIMIT, 30);
});

test('rate limit: first 30 requests pass, the 31st is blocked', () => {
  resetRateLimit();
  for (let i = 0; i < 30; i++) assert.equal(planRateLimited('1.2.3.4'), false, `request ${i + 1}`);
  assert.equal(planRateLimited('1.2.3.4'), true);
});

test('rate limit: different IPs have independent limits', () => {
  resetRateLimit();
  for (let i = 0; i < 30; i++) planRateLimited('10.0.0.1');
  assert.equal(planRateLimited('10.0.0.1'), true);
  assert.equal(planRateLimited('10.0.0.2'), false);
});

test('rate limit: resetRateLimit clears the block', () => {
  resetRateLimit();
  for (let i = 0; i < 30; i++) planRateLimited('9.9.9.9');
  assert.equal(planRateLimited('9.9.9.9'), true);
  resetRateLimit();
  assert.equal(planRateLimited('9.9.9.9'), false);
});

test('rate limit: an unknown / empty IP is still limited, not exempt', () => {
  resetRateLimit();
  for (let i = 0; i < 30; i++) planRateLimited('unknown');
  assert.equal(planRateLimited('unknown'), true);
});

test('rate limit: exactly at the boundary, 29 passes then 30th passes, 31st fails', () => {
  resetRateLimit();
  for (let i = 0; i < 29; i++) assert.equal(planRateLimited('5.5.5.5'), false);
  assert.equal(planRateLimited('5.5.5.5'), false); // 30th
  assert.equal(planRateLimited('5.5.5.5'), true); // 31st
});

test('rate limit: a second reset in a row is safe', () => {
  resetRateLimit();
  resetRateLimit();
  assert.equal(planRateLimited('7.7.7.7'), false);
});
