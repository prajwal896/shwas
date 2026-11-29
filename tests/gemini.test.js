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

test('gemini: GEMINI_MODEL pins a single model', async () => {
  process.env.GEMINI_MODEL = 'gemini-3.8-flash';
  const seen = [];
  const original = global.fetch;
  global.fetch = async (url) => { seen.push(String(url)); return { ok: true, json: async () => geminiReply(GOOD_PLAN) }; };
  try {
    const r = await gemini(INPUT);
    assert.equal(seen.length, 1);
    assert.match(seen[0], /gemini-3\.8-flash/);
    assert.equal(r.model, 'gemini-3.8-flash');
  } finally { global.fetch = original; delete process.env.GEMINI_MODEL; }
});

test('gemini: when every model fails, it throws the last error', async () => {
  const original = global.fetch;
  global.fetch = async () => ({ ok: false, status: 503, text: async () => 'overloaded' });
  try {
    await assert.rejects(() => gemini(INPUT), /503/);
  } finally { global.fetch = original; }
});

test('gemini: a 2.5-flash model sends thinkingBudget 0 in the request', async () => {
  process.env.GEMINI_MODEL = 'gemini-2.5-flash-lite';
  let sentBody = null;
  const original = global.fetch;
  global.fetch = async (url, opts) => { sentBody = JSON.parse(opts.body); return { ok: true, json: async () => geminiReply(GOOD_PLAN) }; };
  try {
    await gemini(INPUT);
    assert.deepEqual(sentBody.generationConfig.thinkingConfig, { thinkingBudget: 0 });
    assert.equal(sentBody.generationConfig.responseMimeType, 'application/json');
    assert.ok(sentBody.systemInstruction.parts[0].text.length > 100);
  } finally { global.fetch = original; delete process.env.GEMINI_MODEL; }
});

test('gemini: the prompt input is passed through as JSON in the request', async () => {
  let sentBody = null;
  const original = global.fetch;
  global.fetch = async (url, opts) => { sentBody = JSON.parse(opts.body); return { ok: true, json: async () => geminiReply(GOOD_PLAN) }; };
  try {
    await gemini({ city: 'Pune', live_air: { aqi_cpcb_scale: 42 } });
    const userText = sentBody.contents[0].parts[0].text;
    assert.match(userText, /Pune/);
    assert.match(userText, /42/);
  } finally { global.fetch = original; }
});
