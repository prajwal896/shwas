// Tests for lib/air.js — live-data fetching, unit conversion and caching.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getAir, clearCache } = require('../lib/air');

const CITY = { name: 'Pune', lat: 18.5204, lon: 73.8567 };

function meteoReply(pm25 = 35, pm10 = 70) {
  return {
    current: { time: '2026-11-29T12:00', pm10, pm2_5: pm25, carbon_monoxide: 800, nitrogen_dioxide: 30, sulphur_dioxide: 10, ozone: 30 },
    hourly: {
      time: Array.from({ length: 24 }, (_, i) => `2026-11-29T${String(i).padStart(2, '0')}:00`),
      pm10: Array(24).fill(pm10), pm2_5: Array(24).fill(pm25),
    },
  };
}

test.beforeEach(() => { clearCache(); delete process.env.OPENAQ_API_KEY; });

test('getAir: model source, CPCB AQI and outlook are computed from Open-Meteo', async () => {
  let calls = 0;
  const original = global.fetch;
  global.fetch = async (url) => {
    calls++;
    if (String(url).includes('air-quality-api')) return { ok: true, json: async () => meteoReply() };
    return { ok: true, json: async () => ({ current: { temperature_2m: 24, relative_humidity_2m: 45, wind_speed_10m: 12 } }) };
  };
  try {
    const data = await getAir(CITY);
    assert.equal(data.city, 'Pune');
    assert.equal(data.aqi, 71); // PM10 70 -> sub-index 71, the worst pollutant (PM2.5 35 -> 59)
    assert.equal(data.main, 'pm10');
    assert.equal(data.name, 'Satisfactory');
    assert.equal(data.source.kind, 'model');
    assert.equal(data.weather.temp_c, 24);
    assert.equal(data.hourly.length, 24);
    assert.ok(data.outlook.cleanest_3h.avg_aqi > 0);
    // Second call inside the 5-minute cache must not fetch again.
    await getAir(CITY);
    assert.equal(calls, 2, 'cached call should not re-fetch');
  } finally { global.fetch = original; }
});

test('getAir: a failing upstream surfaces as an error, not a silent wrong number', async () => {
  const original = global.fetch;
  global.fetch = async () => ({ ok: false, status: 502, text: async () => 'bad gateway' });
  try {
    await assert.rejects(() => getAir(CITY), /502/);
  } finally { global.fetch = original; }
});

test('getAir: outlook picks the cleanest and worst 3-hour windows', async () => {
  const original = global.fetch;
  // PM2.5 is 20 for hours 0-2 (cleanest), 200 for hours 10-12 (worst), 60 elsewhere.
  const pm25 = Array(24).fill(60);
  pm25[0] = 20; pm25[1] = 20; pm25[2] = 20;
  pm25[10] = 200; pm25[11] = 200; pm25[12] = 200;
  global.fetch = async (url) => {
    if (String(url).includes('air-quality-api')) {
      return { ok: true, json: async () => ({
        current: { time: '2026-11-29T12:00', pm10: 80, pm2_5: 60, carbon_monoxide: 800, nitrogen_dioxide: 30, sulphur_dioxide: 10, ozone: 30 },
        hourly: { time: Array.from({ length: 24 }, (_, i) => `2026-11-29T${String(i).padStart(2, '0')}:00`), pm10: Array(24).fill(80), pm2_5: pm25 },
      }) };
    }
    return { ok: true, json: async () => ({ current: { temperature_2m: 24, relative_humidity_2m: 45, wind_speed_10m: 12 } }) };
  };
  try {
    clearCache();
    const data = await getAir(CITY);
    assert.ok(data.outlook.cleanest_3h.from.includes('T00:00'), data.outlook.cleanest_3h.from);
    assert.ok(data.outlook.worst_3h.from.includes('T10:00'), data.outlook.worst_3h.from);
    assert.ok(data.outlook.cleanest_3h.avg_aqi < data.outlook.worst_3h.avg_aqi);
  } finally { global.fetch = original; }
});

test('getAir: with an OpenAQ key, measured data wins and units are converted', async () => {
  process.env.OPENAQ_API_KEY = 'test-openaq-key';
  const original = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('openaq.org/v3/locations?')) {
      return { ok: true, json: async () => ({ results: [{ id: 7, name: 'Pune Station', datetimeLast: { utc: new Date().toISOString() }, coordinates: { latitude: 18.53, longitude: 73.86 }, provider: { name: 'CPCB' }, sensors: [
        { id: 1, parameter: { name: 'pm25', units: 'µg/m³' } },
        { id: 2, parameter: { name: 'no2', units: 'ppb' } },
        { id: 3, parameter: { name: 'co', units: 'ppm' } },
      ] }] }) };
    }
    if (u.includes('openaq.org/v3/locations/7/latest')) {
      return { ok: true, json: async () => ({ results: [
        { sensorsId: 1, value: 55, datetime: { utc: new Date().toISOString() } },
        { sensorsId: 2, value: 40, datetime: { utc: new Date().toISOString() } }, // 40 ppb NO2 -> 75.2 ug/m3
        { sensorsId: 3, value: 1, datetime: { utc: new Date().toISOString() } }, // 1 ppm CO -> 1.145 mg/m3
      ] }) };
    }
    if (u.includes('air-quality-api')) return { ok: true, json: async () => meteoReply() };
    return { ok: true, json: async () => ({ current: { temperature_2m: 24, relative_humidity_2m: 45, wind_speed_10m: 12 } }) };
  };
  try {
    clearCache();
    const data = await getAir(CITY);
    assert.equal(data.source.kind, 'measured');
    assert.match(data.source.name, /OpenAQ/);
    assert.match(data.source.detail, /Pune Station/);
    assert.equal(data.conc.pm25, 55);
    assert.ok(Math.abs(data.conc.no2 - 75.2) < 0.01, `NO2 was ${data.conc.no2}`);
    assert.ok(Math.abs(data.conc.co - 1.145) < 0.001, `CO was ${data.conc.co}`);
  } finally { global.fetch = original; delete process.env.OPENAQ_API_KEY; }
});

test('getAir: stale OpenAQ stations are ignored and the model is used', async () => {
  process.env.OPENAQ_API_KEY = 'test-openaq-key';
  const original = global.fetch;
  global.fetch = async (url) => {
    const u = String(url);
    if (u.includes('openaq.org/v3/locations?')) {
      // Last reading 10 hours ago — too old, must be skipped.
      return { ok: true, json: async () => ({ results: [{ id: 9, name: 'Old Station', datetimeLast: { utc: new Date(Date.now() - 10 * 36e5).toISOString() }, coordinates: { latitude: 18.53, longitude: 73.86 }, sensors: [{ id: 1, parameter: { name: 'pm25', units: 'µg/m³' } }] }] }) };
    }
    if (u.includes('air-quality-api')) return { ok: true, json: async () => meteoReply() };
    return { ok: true, json: async () => ({ current: { temperature_2m: 24, relative_humidity_2m: 45, wind_speed_10m: 12 } }) };
  };
  try {
    clearCache();
    const data = await getAir(CITY);
    assert.equal(data.source.kind, 'model');
  } finally { global.fetch = original; delete process.env.OPENAQ_API_KEY; }
});

test('getAir: different cities are cached separately', async () => {
  let calls = 0;
  const original = global.fetch;
  global.fetch = async (url) => {
    calls++;
    if (String(url).includes('air-quality-api')) return { ok: true, json: async () => meteoReply() };
    return { ok: true, json: async () => ({ current: { temperature_2m: 24, relative_humidity_2m: 45, wind_speed_10m: 12 } }) };
  };
  try {
    clearCache();
    await getAir(CITY);
    await getAir({ name: 'Delhi', lat: 28.6139, lon: 77.209 });
    assert.equal(calls, 4, 'two cities, two fetches each (air + weather)');
    await getAir(CITY);
    assert.equal(calls, 4, 'cached Pune call makes no new fetch');
  } finally { global.fetch = original; }
});
