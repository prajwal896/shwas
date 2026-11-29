// HTTP handler shared by the local server (server.js) and every Vercel
// serverless entry (api/*.js). One handler, one behaviour, everywhere.
'use strict';

const fs = require('fs');
const path = require('path');
const { CITIES, PERSONAS } = require('./cities');
const { getAir } = require('./air');
const { gemini } = require('./gemini');
const { fallback } = require('./fallback');
const { resolveCityFromQuery, validatePlanBody } = require('./validate');
const { securityHeaders, planRateLimited } = require('./security');

const MAX_PLAN_BODY_BYTES = 10 * 1024;

function send(res, code, body, type = 'application/json') {
  const isHtml = type === 'text/html';
  const headers = {
    ...securityHeaders(isHtml),
    'Content-Type': `${type}; charset=utf-8`,
    'Cache-Control': isHtml ? 'public, max-age=300' : 'no-store',
  };
  res.writeHead(code, headers);
  res.end(isHtml ? body : JSON.stringify(body));
}

function clientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  return (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : null)
    || req.socket?.remoteAddress || 'unknown';
}

async function readJsonBody(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > MAX_PLAN_BODY_BYTES) throw new Error('Request body too large');
  }
  if (!body.trim()) throw new Error('Empty request body');
  return JSON.parse(body);
}

async function handler(req, res) {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8'), 'text/html');
    }
    if (url.pathname === '/api/cities') {
      return send(res, 200, {
        cities: CITIES,
        personas: PERSONAS,
        ai: Boolean(process.env.GEMINI_API_KEY),
        openaq: Boolean(process.env.OPENAQ_API_KEY),
      });
    }
    if (url.pathname === '/api/air') {
      const city = resolveCityFromQuery(url.searchParams);
      if (!city) return send(res, 400, { error: 'Unknown city — pick a listed city or pass a valid lat/lon' });
      return send(res, 200, await getAir(city));
    }
    if (url.pathname === '/api/plan' && req.method === 'POST') {
      if (planRateLimited(clientIp(req))) {
        return send(res, 429, { error: 'Too many plan requests — please wait a minute and try again' });
      }
      let parsed;
      try {
        parsed = await readJsonBody(req);
      } catch (e) {
        return send(res, 400, { error: e.message.includes('JSON') ? 'Request body must be valid JSON' : e.message });
      }
      const checked = validatePlanBody(parsed);
      if (!checked.ok) return send(res, 400, { error: checked.error });

      const air = await getAir(checked.city);
      const p = checked.profile;
      const input = {
        city: air.city, persona: p.persona, commute_mode: p.commute,
        has_air_purifier: p.purifier, cooks_with: p.cooking,
        health_conditions: p.conditions, user_notes: p.notes,
        live_air: {
          aqi_cpcb_scale: air.aqi, category: air.name, main_pollutant: air.main,
          pollutants_ug_m3: air.conc, source: air.source.name, measured_at: air.time,
        },
        weather: air.weather, next_24h: air.outlook,
      };
      let out;
      if (process.env.GEMINI_API_KEY) {
        try {
          const result = await gemini(input);
          out = { plan: result.plan, by: `Gemini ${result.model}` };
        } catch (e) {
          console.error('Gemini failed:', e.message);
        }
      }
      if (!out) out = { plan: fallback(air), by: 'Rule-based fallback (Gemini unavailable)' };
      return send(res, 200, out);
    }
    if (url.pathname === '/api/plan') {
      return send(res, 405, { error: 'Use POST for /api/plan' });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e.message);
    return send(res, 502, { error: `Could not fetch live air quality data: ${e.message}` });
  }
}

module.exports = handler;
module.exports.send = send;
module.exports.MAX_PLAN_BODY_BYTES = MAX_PLAN_BODY_BYTES;
