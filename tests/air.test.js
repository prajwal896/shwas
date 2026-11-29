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
