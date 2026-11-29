// Input validation for the public API. Every value the client can send is
// checked here before it reaches a fetch, a prompt, or a response, so a bad
// or hostile request gets a 400 — never a crash, a prompt injection, or a
// wild upstream call.
'use strict';

const { COMMUTE_MODES, COOKING_FUELS, HEALTH_CONDITIONS, PERSONAS, findCity } = require('./cities');

function cleanText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/** Parse lat/lon query params. Returns { lat, lon } or null when missing/out of range. */
function parseCoords(query) {
  // Number(null) is 0, so a missing param must be rejected explicitly.
  if (!query.has('lat') || !query.has('lon')) return null;
  const rawLat = query.get('lat');
  const rawLon = query.get('lon');
  if (rawLat === null || rawLon === null || rawLat.trim() === '' || rawLon.trim() === '') return null;
  const lat = Number(rawLat);
  const lon = Number(rawLon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

/** Resolve a city name or lat/lon pair from a query string. Returns a city object or null. */
function resolveCityFromQuery(query) {
  const byName = findCity(query.get('city'));
  if (byName) return byName;
  const coords = parseCoords(query);
  if (coords) return { name: 'My location', ...coords };
  return null;
}

/** Validate and normalise a POST /api/plan body. Returns { ok, city, profile, error }. */
function validatePlanBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Request body must be a JSON object' };
  }
  const city = findCity(body.city)
    || (Number.isFinite(Number(body.lat)) && Number.isFinite(Number(body.lon))
      && Number(body.lat) >= -90 && Number(body.lat) <= 90
      && Number(body.lon) >= -180 && Number(body.lon) <= 180
      ? { name: 'My location', lat: Number(body.lat), lon: Number(body.lon) } : null);
  if (!city) return { ok: false, error: 'Unknown city' };

  const conditions = Array.isArray(body.conditions)
    ? [...new Set(body.conditions.filter((c) => HEALTH_CONDITIONS.includes(c)))].slice(0, 4)
    : [];
  return {
    ok: true,
    city,
    profile: {
      persona: PERSONAS.includes(body.persona) ? body.persona : PERSONAS[0],
      commute: COMMUTE_MODES.includes(body.commute) ? body.commute : '',
      cooking: COOKING_FUELS.includes(body.cooking) ? body.cooking : '',
      purifier: body.purifier === true,
      conditions,
      notes: cleanText(body.notes, 200),
    },
  };
}

module.exports = { cleanText, parseCoords, resolveCityFromQuery, validatePlanBody };
