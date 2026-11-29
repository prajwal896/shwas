'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fallback } = require('../lib/fallback');

const baseAir = {
  aqi: 387, name: 'Very Poor', main: 'pm25',
  outlook: { cleanest_3h: { from: '2026-11-29T14:00:00+05:30', avg_aqi: 210 }, worst_3h: { from: '2026-11-29T08:00:00+05:30', avg_aqi: 420 } },
};

test('fallback: always returns all three sections with title/action/why/impact', () => {
  const plan = fallback(baseAir);
  for (const section of ['routine', 'indoor', 'sustainable']) {
    assert.ok(Array.isArray(plan[section]) && plan[section].length >= 1, section);
    for (const item of plan[section]) {
      for (const field of ['title', 'action', 'why', 'impact']) {
        assert.equal(typeof item[field], 'string', `${section}.${field}`);
        assert.ok(item[field].length > 0, `${section}.${field} is not empty`);
      }
    }
  }
});

test('fallback: headline quotes the real AQI and says it is offline advice', () => {
  const plan = fallback(baseAir);
  assert.ok(plan.headline.includes('387'), plan.headline);
  assert.ok(plan.headline.includes('Very Poor'), plan.headline);
  assert.match(plan.headline, /rule-based/i);
});

test('fallback: bad air pushes public transport + mask, good air stays light', () => {
  const bad = fallback(baseAir);
  assert.match(bad.routine.map((i) => i.action).join(' '), /N95/);
  const good = fallback({ ...baseAir, aqi: 42, name: 'Good', main: 'pm10', outlook: null });
  assert.ok(good.headline.includes('42'));
  assert.doesNotMatch(good.routine.map((i) => i.action).join(' '), /N95/);
  assert.ok(good.routine[0].action.length > 0);
});

test('fallback: no outlook still produces a usable plan', () => {
  const plan = fallback({ ...baseAir, outlook: null });
  assert.ok(plan.routine[0].action.length > 0);
});

test('fallback: routine has 2 items, indoor 2, sustainable 1', () => {
  const plan = fallback(baseAir);
  assert.equal(plan.routine.length, 2);
  assert.equal(plan.indoor.length, 2);
  assert.equal(plan.sustainable.length, 1);
});

test('fallback: cleanest-window advice quotes the outlook AQI when present', () => {
  const plan = fallback(baseAir);
  assert.match(plan.routine[0].action, /210/);
});

test('fallback: Good air headline still names the category', () => {
  const plan = fallback({ ...baseAir, aqi: 32, name: 'Good', main: 'pm10', outlook: null });
  assert.ok(plan.headline.includes('32'));
  assert.ok(plan.headline.includes('Good'));
});
