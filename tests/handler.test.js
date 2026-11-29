// Tests for lib/handler.js — the public HTTP surface.
// Network is stubbed: no test ever hits Open-Meteo, OpenAQ or Gemini.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../lib/handler');
const { clearCache } = require('../lib/air');
const { resetRateLimit } = require('../lib/security');

function mockRes() {
  const res = {
    status: null, headers: null, body: '',
    writeHead(code, headers) { this.status = code; this.headers = headers; },
    end(data) { this.body = data; this.done = true; },
  };
  return res;
}

// Minimal async-iterable request. `body` is the raw POST string (or '').
function mockReq(url, { method = 'GET', body = '', ip = '127.0.0.1' } = {}) {
  const req = {
    url, method,
    headers: { 'x-forwarded-for': ip },
    socket: { remoteAddress: ip },
    async *[Symbol.asyncIterator]() { if (body) yield body; },
  };
  return req;
}

function json(res) { return JSON.parse(res.body); }

// Stub fetch with a fixed Open-Meteo reply (Delhi-like, Very Poor) and a
// failing OpenAQ call, so getAir falls back to the model source.
function stubFetch() {
  const original = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('air-quality-api.open-meteo.com')) {
      return {
        ok: true,
        json: async () => ({
          current: { time: '2026-11-29T12:00', pm10: 320, pm2_5: 210, carbon_monoxide: 1200, nitrogen_dioxide: 60, sulphur_dioxide: 20, ozone: 40 },
          hourly: {
            time: Array.from({ length: 24 }, (_, i) => `2026-11-29T${String(i).padStart(2, '0')}:00`),
            pm10: Array(24).fill(300), pm2_5: Array(24).fill(200),
          },
        }),
      };
    }
    if (u.includes('api.open-meteo.com')) {
      return { ok: true, json: async () => ({ current: { temperature_2m: 18, relative_humidity_2m: 60, wind_speed_10m: 8 } }) };
    }
    return { ok: false, status: 500, text: async () => 'upstream down' };
  };
  return () => { global.fetch = original; };
}

test.beforeEach(() => { clearCache(); resetRateLimit(); delete process.env.GEMINI_API_KEY; delete process.env.OPENAQ_API_KEY; });

test('GET /api/cities lists 24 cities + 5 personas and reports AI status', async () => {
  const res = mockRes();
  await handler(mockReq('/api/cities'), res);
  assert.equal(res.status, 200);
  const data = json(res);
  assert.equal(data.cities.length, 24);
  assert.equal(data.personas.length, 5);
  assert.equal(data.cities[0].name, 'Delhi');
  assert.equal(data.ai, false);
  assert.equal(data.openaq, false);
});

test('GET / returns the HTML page with security headers', async () => {
  const res = mockRes();
  await handler(mockReq('/'), res);
  assert.equal(res.status, 200);
  assert.match(res.headers['Content-Type'], /text\/html/);
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
  assert.match(res.headers['Content-Security-Policy'], /frame-ancestors 'none'/);
  assert.match(res.body, /Shwas/);
  assert.match(res.body, /Skip to air quality results/);
});

test('GET /api/air with a listed city returns live-shaped data (mocked upstream)', async () => {
  const restore = stubFetch();
  try {
    const res = mockRes();
    await handler(mockReq('/api/air?city=Delhi'), res);
    assert.equal(res.status, 200);
    const data = json(res);
    assert.equal(data.city, 'Delhi');
    assert.ok(data.aqi > 300, `expected Very Poor AQI, got ${data.aqi}`);
    assert.equal(data.name, 'Very Poor');
    assert.equal(data.source.kind, 'model'); // no OpenAQ key in tests
    assert.equal(data.hourly.length, 24);
    assert.ok(data.outlook.cleanest_3h.avg_aqi > 0);
    assert.equal(res.headers['Cache-Control'], 'no-store');
  } finally { restore(); }
});

test('GET /api/air rejects an unknown city and bad coords with 400', async () => {
  for (const url of ['/api/air?city=Atlantis', '/api/air?lat=999&lon=73', '/api/air']) {
    const res = mockRes();
    await handler(mockReq(url), res);
    assert.equal(res.status, 400, url);
    assert.match(json(res).error, /Unknown city/);
  }
});

test('unknown routes are 404 and GET /api/plan is 405', async () => {
  const notFound = mockRes();
  await handler(mockReq('/nope'), notFound);
  assert.equal(notFound.status, 404);
  const planGet = mockRes();
  await handler(mockReq('/api/plan'), planGet);
  assert.equal(planGet.status, 405);
});

test('POST /api/plan without a Gemini key returns the rule-based fallback', async () => {
  const restore = stubFetch();
  try {
    const res = mockRes();
    await handler(mockReq('/api/plan', {
      method: 'POST',
      body: JSON.stringify({ city: 'Pune', persona: 'Student', commute: 'Metro or bus' }),
    }), res);
    assert.equal(res.status, 200);
    const data = json(res);
    assert.match(data.by, /Rule-based fallback/);
    assert.ok(data.plan.headline.includes('Pune') || data.plan.headline.includes('AQI'));
    assert.ok(data.plan.routine.length >= 2);
    assert.ok(data.plan.indoor.length >= 1);
    assert.ok(data.plan.sustainable.length >= 1);
  } finally { restore(); }
});

test('POST /api/plan rejects bad JSON, unknown city and empty body with 400', async () => {
  const cases = [
    ['{not json', /valid JSON/],
    [JSON.stringify({ city: 'Atlantis' }), /Unknown city/],
    ['', /Empty request body/],
  ];
  for (const [body, pattern] of cases) {
    resetRateLimit();
    const res = mockRes();
    await handler(mockReq('/api/plan', { method: 'POST', body }), res);
    assert.equal(res.status, 400, body);
    assert.match(json(res).error, pattern);
  }
});

test('POST /api/plan is rate-limited after 30 requests from one IP', async () => {
  const restore = stubFetch();
  try {
    let last;
    for (let i = 0; i < 31; i++) {
      const res = mockRes();
      await handler(mockReq('/api/plan', {
        method: 'POST',
        body: JSON.stringify({ city: 'Delhi' }),
        ip: '10.0.0.9',
      }), res);
      last = res;
    }
    assert.equal(last.status, 429);
    assert.match(json(last).error, /Too many/);
  } finally { restore(); }
});

test('GET /api/cities reports ai:true when a Gemini key is set', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  try {
    const res = mockRes();
    await handler(mockReq('/api/cities'), res);
    assert.equal(json(res).ai, true);
  } finally { delete process.env.GEMINI_API_KEY; }
});

test('GET /api/air works with lat/lon as well as a city name', async () => {
  const restore = stubFetch();
  try {
    const res = mockRes();
    await handler(mockReq('/api/air?lat=18.52&lon=73.85'), res);
    assert.equal(res.status, 200);
    assert.equal(json(res).city, 'My location');
  } finally { restore(); }
});

test('POST /api/plan with a mocked Gemini key returns a Gemini plan', async () => {
  process.env.GEMINI_API_KEY = 'test-key';
  const original = global.fetch;
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('generativelanguage.googleapis.com')) {
      return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ headline: 'Delhi is Very Poor today.', routine: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }], indoor: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }], sustainable: [{ title: 'T', action: 'A', why: 'W', impact: 'I' }] }) }] } }] }) };
    }
    if (u.includes('air-quality-api.open-meteo.com')) {
      return { ok: true, json: async () => ({
        current: { time: '2026-11-29T12:00', pm10: 320, pm2_5: 210, carbon_monoxide: 1200, nitrogen_dioxide: 60, sulphur_dioxide: 20, ozone: 40 },
        hourly: { time: Array.from({ length: 24 }, (_, i) => `2026-11-29T${String(i).padStart(2, '0')}:00`), pm10: Array(24).fill(300), pm2_5: Array(24).fill(200) },
      }) };
    }
    return { ok: true, json: async () => ({ current: { temperature_2m: 18, relative_humidity_2m: 60, wind_speed_10m: 8 } }) };
  };
  try {
    const res = mockRes();
    await handler(mockReq('/api/plan', { method: 'POST', body: JSON.stringify({ city: 'Delhi', persona: 'Student' }) }), res);
    assert.equal(res.status, 200);
    assert.match(json(res).by, /Gemini/);
    assert.equal(json(res).plan.headline, 'Delhi is Very Poor today.');
  } finally { global.fetch = original; delete process.env.GEMINI_API_KEY; }
});

test('POST /api/plan rejects a body over 10 KB with 400', async () => {
  const res = mockRes();
  await handler(mockReq('/api/plan', { method: 'POST', body: JSON.stringify({ city: 'Delhi', notes: 'x'.repeat(11000) }) }), res);
  assert.equal(res.status, 400);
  assert.match(json(res).error, /too large/);
});

test('API responses carry no-store and a locked-down CSP', async () => {
  const res = mockRes();
  await handler(mockReq('/api/cities'), res);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.headers['Content-Security-Policy'], "default-src 'none'; frame-ancestors 'none'");
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
});

test('GET /api/air for an unknown city does not call the upstream APIs', async () => {
  let calls = 0;
  const original = global.fetch;
  global.fetch = async () => { calls++; return { ok: true, json: async () => ({}) }; };
  try {
    const res = mockRes();
    await handler(mockReq('/api/air?city=Atlantis'), res);
    assert.equal(res.status, 400);
    assert.equal(calls, 0);
  } finally { global.fetch = original; }
});
