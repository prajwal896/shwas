// Tests for lib/gemini.js — schema-validated AI replies and model fallback.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { gemini } = require('../lib/gemini');

const INPUT = { city: 'Delhi', live_air: { aqi_cpcb_scale: 387 } };
const GOOD_PLAN = {
  headline: 'Delhi air is Very Poor today.',
  routine: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }],
  indoor: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }],
  sustainable: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }],
};

function geminiReply(plan) {
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }] };
}

test.beforeEach(() => { process.env.GEMINI_API_KEY = 'test-key'; delete process.env.GEMINI_MODEL; });
test.afterEach(() => { delete process.env.GEMINI_API_KEY; });

test('gemini: a valid reply returns the plan and the model that produced it', async () => {
  const seen = [];
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    seen.push(String(url));
    assert.match(opts.headers['x-goog-api-key'], /test-key/);
    assert.equal(opts.method, 'POST');
    return { ok: true, json: async () => geminiReply(GOOD_PLAN) };
  };
  try {
    const r = await gemini(INPUT);
    assert.deepEqual(r.plan, GOOD_PLAN);
    assert.match(r.model, /gemini-3\.5-flash-lite/);
    assert.equal(seen.length, 1);
  } finally { global.fetch = original; }
});

test('gemini: an incomplete plan makes it try the next model', async () => {
  let calls = 0;
  const original = global.fetch;
  global.fetch = async () => {
    calls++;
    if (calls === 1) return { ok: true, json: async () => geminiReply({ headline: 'x' }) }; // missing sections
    return { ok: true, json: async () => geminiReply(GOOD_PLAN) };
  };
  try {
    const r = await gemini(INPUT);
    assert.equal(calls, 2);
    assert.ok(r.plan.routine.length > 0);
  } finally { global.fetch = original; }
});

test('gemini: no API key throws before any network call', async () => {
  delete process.env.GEMINI_API_KEY;
  let calls = 0;
  const original = global.fetch;
  global.fetch = async () => { calls++; return { ok: true, json: async () => geminiReply(GOOD_PLAN) }; };
  try {
    await assert.rejects(() => gemini(INPUT), /GEMINI_API_KEY/);
    assert.equal(calls, 0);
  } finally { global.fetch = original; }
});
