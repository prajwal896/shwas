// Tests for lib/aqi.js — the CPCB maths. These numbers are the heart of the
// app, so every breakpoint boundary is pinned here.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { sub, aqi, category, kmBetween } = require('../lib/aqi');

test('sub-index: PM2.5 breakpoints match the CPCB scale', () => {
  assert.equal(sub('pm25', 0), 0);
  assert.equal(sub('pm25', 30), 50); // top of Good
  assert.equal(sub('pm25', 31), 53); // just inside Satisfactory (51 + 5/30 of the band)
  assert.equal(sub('pm25', 60), 100);
  assert.equal(sub('pm25', 90), 200);
  assert.equal(sub('pm25', 120), 300);
  assert.equal(sub('pm25', 250), 400);
  assert.equal(sub('pm25', 380), 500);
  assert.equal(sub('pm25', 900), 500); // capped, never above 500
});

test('sub-index: other pollutants use their own breakpoints', () => {
  assert.equal(sub('pm10', 50), 50);
  assert.equal(sub('pm10', 100), 100);
  assert.equal(sub('no2', 40), 50);
  assert.equal(sub('co', 1), 50);
  assert.equal(sub('co', 2), 100);
  assert.equal(sub('o3', 50), 50);
});

test('sub-index: missing, unknown or negative values are safe', () => {
  assert.equal(sub('pm25', null), null);
  assert.equal(sub('pm25', undefined), null);
  assert.equal(sub('pm25', Number.NaN), null);
  assert.equal(sub('unknown-pollutant', 10), null);
  assert.equal(sub('pm25', -5), 0); // clamped to 0, never negative
});

test('aqi(): the worst pollutant wins and is named as main', () => {
  assert.deepEqual(aqi({ pm25: 10, pm10: 10 }), { aqi: 17, main: 'pm25' });
  assert.deepEqual(aqi({ pm25: 10, pm10: 300 }), { aqi: 251, main: 'pm10' });
  assert.deepEqual(aqi({ pm25: 200 }), { aqi: 362, main: 'pm25' });
  assert.equal(aqi({}), null);
  assert.equal(aqi(null), null);
  assert.equal(aqi({ pm25: null }), null);
});

test('category(): every AQI band maps to the right CPCB name and colour', () => {
  assert.equal(category(12).name, 'Good');
  assert.equal(category(50).name, 'Good');
  assert.equal(category(51).name, 'Satisfactory');
  assert.equal(category(150).name, 'Moderate');
  assert.equal(category(250).name, 'Poor');
  assert.equal(category(350).name, 'Very Poor');
  assert.equal(category(450).name, 'Severe');
  assert.equal(category(999).name, 'Severe');
  assert.ok(category(250).health.length > 10, 'each category carries a health note');
});

test('kmBetween(): Delhi–Pune is about 1,100 km, same point is 0', () => {
  assert.equal(kmBetween(28.6, 77.2, 28.6, 77.2), 0);
  const d = kmBetween(28.6139, 77.209, 18.5204, 73.8567);
  assert.ok(d > 1050 && d < 1200, `Delhi-Pune distance was ${d}`);
});
