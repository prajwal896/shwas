// Tests for lib/cities.js — the city list and option lists the UI and API share.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { CITIES, PERSONAS, COMMUTE_MODES, COOKING_FUELS, HEALTH_CONDITIONS, findCity } = require('../lib/cities');

test('cities: exactly 24 Indian cities, all with a name and valid lat/lon', () => {
  assert.equal(CITIES.length, 24);
  for (const c of CITIES) {
    assert.equal(typeof c.name, 'string');
    assert.ok(c.name.length > 0);
    assert.ok(c.lat >= 8 && c.lat <= 37, `${c.name} lat ${c.lat} is outside India`);
    assert.ok(c.lon >= 68 && c.lon <= 97, `${c.name} lon ${c.lon} is outside India`);
  }
});

test('cities: names are unique (no city listed twice)', () => {
  const names = CITIES.map((c) => c.name);
  assert.equal(new Set(names).size, names.length);
});

test('cities: Delhi, Mumbai, Pune and Pimpri-Chinchwad are all present', () => {
  for (const name of ['Delhi', 'Mumbai', 'Pune', 'Pimpri-Chinchwad', 'Kolkata', 'Bengaluru']) {
    assert.ok(CITIES.some((c) => c.name === name), name);
  }
  assert.deepEqual(findCity('Pune'), { name: 'Pune', lat: 18.5204, lon: 73.8567 });
});

test('findCity: case-insensitive and trims whitespace', () => {
  assert.equal(findCity('DELHI').name, 'Delhi');
  assert.equal(findCity('  pune  ').name, 'Pune');
  assert.equal(findCity('Pimpri-chinchwad').name, 'Pimpri-Chinchwad');
});

test('findCity: unknown, empty and non-string input return undefined', () => {
  assert.equal(findCity('Atlantis'), undefined);
  assert.equal(findCity(''), undefined);
  assert.equal(findCity('   '), undefined);
  assert.equal(findCity(null), undefined);
  assert.equal(findCity(123), undefined);
  assert.equal(findCity(undefined), undefined);
});

test('personas: exactly 5, unique, and covering the challenge personas', () => {
  assert.equal(PERSONAS.length, 5);
  assert.equal(new Set(PERSONAS).size, 5);
  assert.ok(PERSONAS.includes('Student'));
  assert.ok(PERSONAS.includes('Senior citizen'));
  assert.ok(PERSONAS.includes('Outdoor or gig worker'));
  assert.ok(PERSONAS.includes('Family with young children'));
});

test('option lists: commute, cooking and health options are non-empty and unique', () => {
  assert.ok(COMMUTE_MODES.length >= 5);
  assert.ok(COOKING_FUELS.includes('LPG'));
  assert.ok(COOKING_FUELS.includes('Wood, coal or biomass'));
  assert.ok(HEALTH_CONDITIONS.includes('pregnancy'));
  assert.ok(HEALTH_CONDITIONS.includes('asthma or other lung condition'));
  for (const list of [COMMUTE_MODES, COOKING_FUELS, HEALTH_CONDITIONS]) {
    assert.equal(new Set(list).size, list.length);
  }
});
