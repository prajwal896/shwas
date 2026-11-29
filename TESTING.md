# Testing

Run: `npm test` — 74 tests, Node's built-in runner, zero dependencies, no install.

## What is tested

| Area | File | Coverage |
| --- | --- | --- |
| CPCB AQI maths | `tests/aqi.test.js` | Sub-index at every breakpoint boundary (PM2.5, PM10, NO2, CO, O3), worst-pollutant selection, category mapping, distance maths, missing/negative values |
| Offline plan | `tests/fallback.test.js` | All three sections present with title/action/why/impact, headline quotes the real AQI, bad air → N95 advice, no outlook still works |
| Input validation | `tests/validate.test.js` | Valid/out-of-range/junk coords, case-insensitive city match, unknown values → safe defaults, notes capped at 200 chars, duplicate conditions removed, purifier must be exactly true |
| Cities & options | `tests/cities.test.js` | 24 cities with valid India lat/lon, unique names, findCity case/whitespace handling, 5 personas, commute/cooking/health lists |
| Security | `tests/security.test.js` | HTML vs API CSP, header isolation, rate limit 30/min per IP, per-IP independence, reset clears the block |
| HTTP surface | `tests/handler.test.js` | `/api/cities`, `/`, `/api/air` (success + 400s), 404, `GET /api/plan` → 405, `POST /api/plan` (fallback plan, bad JSON / unknown city / empty body → 400), rate limit → 429, security headers |
| Live data | `tests/air.test.js` | Model source + CPCB AQI from a stubbed Open-Meteo reply, 5-minute cache (second call makes no fetch), upstream failure → error, not a wrong number |
| Gemini | `tests/gemini.test.js` | Valid reply → plan + model, incomplete reply → next model tried, no API key → throws before any network call |

Live-data tests also cover the cleanest/worst 3-hour outlook, OpenAQ measured data with ppb/ppm unit conversion, stale stations being ignored, and per-city caching.

Upstream APIs (Open-Meteo, OpenAQ, Gemini) are stubbed with `global.fetch` in tests — no test touches the real internet.

## Manual checks done

- `node server.js` locally, then `GET /api/cities`, `GET /api/air?city=Delhi`, and `POST /api/plan` — all return live-shaped data and a plan.
- Deployed Vercel URL re-checked after each push (`/`, `/api/cities`, `/api/air`, `/api/plan`).
- Accessibility: keyboard-only walkthrough (Tab reaches the skip link first, then every control; focus is always visible), and the hourly chart's "Hourly AQI as text" list matches the bars.
