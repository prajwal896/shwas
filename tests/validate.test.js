'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCoords, resolveCityFromQuery, validatePlanBody } = require('../lib/validate');

test('parseCoords: valid lat/lon pass, out-of-range or junk fail', () => {
  assert.deepEqual(parseCoords(new URLSearchParams('lat=18.52&lon=73.85')), { lat: 18.52, lon: 73.85 });
  assert.equal(parseCoords(new URLSearchParams('lat=91&lon=73')), null);
  assert.equal(parseCoords(new URLSearchParams('lat=18&lon=181')), null);
  assert.equal(parseCoords(new URLSearchParams('lat=abc&lon=73')), null);
  assert.equal(parseCoords(new URLSearchParams('')), null);
});

test('resolveCityFromQuery: listed city wins, then coords, then null', () => {
  assert.equal(resolveCityFromQuery(new URLSearchParams('city=Pune')).name, 'Pune');
  assert.equal(resolveCityFromQuery(new URLSearchParams('city=pune')).name, 'Pune'); // case-insensitive
  assert.equal(resolveCityFromQuery(new URLSearchParams('city=Nowhere')), null);
  assert.equal(resolveCityFromQuery(new URLSearchParams('city=Nowhere&lat=18.5&lon=73.8')).name, 'My location');
  assert.equal(resolveCityFromQuery(new URLSearchParams('city=Atlantis')), null);
});

test('validatePlanBody: a good body is normalised', () => {
  const r = validatePlanBody({
    city: 'Delhi', persona: 'Student', commute: 'Metro or bus', cooking: 'LPG',
    purifier: true, conditions: ['asthma or other lung condition'], notes: '  school at 8am  ',
  });
  assert.equal(r.ok, true);
  assert.equal(r.city.name, 'Delhi');
  assert.equal(r.profile.persona, 'Student');
  assert.equal(r.profile.notes, 'school at 8am');
  assert.deepEqual(r.profile.conditions, ['asthma or other lung condition']);
});

test('validatePlanBody: unknown values fall back to safe defaults, never crash', () => {
  const r = validatePlanBody({ city: 'Pune', persona: 'not a persona', commute: 'rocket', cooking: 'magic', conditions: ['fake-illness', 'pregnancy', 'pregnancy'] });
  assert.equal(r.ok, true);
  assert.equal(r.profile.persona, 'Working professional with a daily commute');
  assert.equal(r.profile.commute, '');
  assert.deepEqual(r.profile.conditions, ['pregnancy']);
});

test('validatePlanBody: unknown city, bad body and long notes are rejected or trimmed', () => {
  assert.equal(validatePlanBody({ city: 'Atlantis' }).ok, false);
  assert.equal(validatePlanBody(null).ok, false);
  assert.equal(validatePlanBody('hello').ok, false);
  assert.equal(validatePlanBody([]).ok, false);
  const r = validatePlanBody({ city: 'Pune', notes: 'x'.repeat(500) });
  assert.equal(r.profile.notes.length, 200);
  // lat/lon body works too
  const geo = validatePlanBody({ lat: 18.52, lon: 73.85 });
  assert.equal(geo.ok, true);
  assert.equal(geo.city.name, 'My location');
  assert.equal(validatePlanBody({ lat: 999, lon: 73 }).ok, false);
});

test('cleanText: trims, caps length and handles non-strings', () => {
  const { cleanText } = require('../lib/validate');
  assert.equal(cleanText('  hello  ', 10), 'hello');
  assert.equal(cleanText('abcdefghij', 5), 'abcde');
  assert.equal(cleanText(null, 10), '');
  assert.equal(cleanText(123, 10), '');
  assert.equal(cleanText('', 10), '');
});

test('parseCoords: whitespace and plus signs are accepted, empty strings rejected', () => {
  assert.deepEqual(parseCoords(new URLSearchParams('lat= 18.5 &lon=73.8')), { lat: 18.5, lon: 73.8 });
  assert.equal(parseCoords(new URLSearchParams('lat=&lon=73')), null);
  assert.equal(parseCoords(new URLSearchParams('lat=18&lon=')), null);
});

test('validatePlanBody: lat/lon given as strings still work', () => {
  const r = validatePlanBody({ lat: '18.52', lon: '73.85' });
  assert.equal(r.ok, true);
  assert.equal(r.city.name, 'My location');
});

test('validatePlanBody: at most 4 health conditions are kept', () => {
  const r = validatePlanBody({
    city: 'Delhi',
    conditions: ['pregnancy', 'heart condition', 'asthma or other lung condition', 'pregnancy', 'heart condition'],
  });
  assert.equal(r.ok, true);
  assert.ok(r.profile.conditions.length <= 3); // only 3 valid values exist, deduped
});

test('validatePlanBody: purifier must be exactly true to count', () => {
  assert.equal(validatePlanBody({ city: 'Delhi', purifier: true }).profile.purifier, true);
  assert.equal(validatePlanBody({ city: 'Delhi', purifier: 'yes' }).profile.purifier, false);
  assert.equal(validatePlanBody({ city: 'Delhi', purifier: 1 }).profile.purifier, false);
  assert.equal(validatePlanBody({ city: 'Delhi' }).profile.purifier, false);
});
