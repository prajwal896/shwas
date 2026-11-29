# Shwas — GenAI Urban Air Quality Assistant

**Live demo:** https://shwas-theta.vercel.app
**Challenge:** PromptWars Challenge 06 — build a GenAI Urban Air Quality Assistant in Google Antigravity.

Shwas tells you today's air in your Indian city, when the smog will be worst in the next 24 hours, and what *you* specifically should do about it — a low-emission daily routine, indoor-air steps, and sustainable alternatives, tailored to your commute, home, and health.

## Chosen vertical

Urban air quality for Indian households in winter smog. The personas are a working professional with a daily commute, a family with young children, a senior citizen, a student, and an outdoor / gig worker. The same AQI means different advice for each of them, so the persona is part of every plan.

## Approach and logic

```
Live data (never invented)                Personal plan (AI interprets, never invents)
─────────────────────────                ─────────────────────────────────────────────
OpenAQ v3 — government monitors           Gemini (JSON-schema response)
  incl. CPCB, <3h old, <25 km     ──┐
                                     ├─► CPCB AQI computed IN CODE ─► Gemini prompt
Open-Meteo Air Quality (CAMS       ──┘   from pollutant concentrations    (live AQI +
  model) + 24h forecast + weather       (sub-index per pollutant,         weather +
                                          worst one wins)                cleanest/worst
                                                                           3-hour windows)
                                                                            │
                                                              Rule-based fallback if
                                                              Gemini is unreachable
```

1. **Fetch live data first.** OpenAQ (measured) is preferred; if no key, no fresh station, or it fails, Open-Meteo's CAMS model is used instead. The source, station, distance, and measurement time are shown on the page, so a model estimate is never passed off as a ground reading.
2. **Compute AQI in code.** CPCB National AQI sub-indices are calculated from the retrieved pollutant concentrations (`lib/aqi.js`). The LLM never generates or estimates an AQI number.
3. **Find the cleanest and worst 3-hour windows** in the next 24 hours from the hourly PM2.5/PM10 forecast, so timing advice is concrete ("plan errands from 2 pm, AQI about 210").
4. **Ask Gemini to interpret, not to invent.** The prompt contains only the live numbers, the persona, commute, cooking fuel, purifier, health conditions, and notes — plus a rule to quote only numbers present in the input, give qualitative (not made-up percentage) impacts, and say plainly when air is Good. The reply is forced to a JSON schema (`headline`, `routine`, `indoor`, `sustainable`); an incomplete reply is retried on the next model.
5. **Fall back gracefully.** If Gemini is unreachable, a rule-based plan (`lib/fallback.js`) is built from the same live AQI and outlook, and the page says so.

## How the solution works

| Route | What it does |
| --- | --- |
| `GET /` | The single-page UI: pick a city (or use your location), persona, commute, cooking fuel, purifier and health conditions, then get a plan. |
| `GET /api/cities` | 24 Indian cities + 5 personas, and whether AI / OpenAQ are configured. |
| `GET /api/air?city=Pune` or `?lat=…&lon=…` | Live AQI, category, main pollutant, pollutant concentrations, 24h hourly AQI, cleanest/worst 3h windows, source, weather. Cached 5 min per city. |
| `POST /api/plan` | `{ city, persona, commute, cooking, purifier, conditions[], notes }` → `{ plan, by }`. Validated, rate-limited (30/min per IP), 10 KB body cap. |

### Project structure

```
server.js            Thin entry: loads .env, starts the HTTP server (local use)
api/                 Vercel serverless entries — all delegate to lib/handler.js
lib/
  aqi.js             CPCB sub-index, category, distance (pure, unit-tested)
  air.js             OpenAQ + Open-Meteo fetching, 5-min cache, outlook windows
  gemini.js          Gemini advice, JSON schema, model fallback list
  fallback.js        Rule-based plan when Gemini is unreachable
  cities.js          City list, personas, commute / cooking / health options
  validate.js        Input validation for every client-supplied value
  security.js        Security headers + /api/plan rate limit
  handler.js         The one HTTP handler used locally and on Vercel
  fetch-json.js      fetch with a 15 s timeout and diagnosable errors
public/index.html    The UI (skip link, live regions, text alternative for charts)
tests/               28 tests, Node's built-in runner, zero dependencies
.github/workflows/  CI: npm test on Node 20 + 22 for every push/PR
```

## Run it

```bash
# 1. Node 18+ (nodejs.org). No dependencies to install.
# 2. Copy .env.example to .env and add your keys (both optional):
#      GEMINI_API_KEY=…   (Google AI Studio — enables Gemini plans)
#      OPENAQ_API_KEY=…   (openaq.org — enables measured CPCB monitor data)
#    Without keys the app still works: Open-Meteo model data + rule-based advice.
# 3. Windows: double-click start.bat. Mac/Linux: ./start.sh  (or: node server.js)
# 4. Open http://localhost:3000
```

## Testing

```bash
npm test          # 28 tests, no install needed (node --test)
```

What is covered: CPCB sub-index boundaries for every pollutant, worst-pollutant selection, category mapping, distance maths, fallback plan shape and content, input validation (unknown city, bad coords, bad JSON, long notes, duplicate conditions), the HTTP surface (`/api/cities`, `/api/air`, `/api/plan` success / 400 / 404 / 405 / 429), security headers, the 5-minute air cache, Gemini's schema validation and model fallback, and that no network call happens without an API key. Upstream APIs are stubbed in tests — no test hits the real internet. CI runs the same suite on Node 20 and 22.

## Security

- API keys live only in `.env` (git-ignored) or the deployment's environment variables — never in code, never in the repo. `.env.example` contains placeholders only.
- Security headers on every response: `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`.
- All client input is validated and whitelisted (city, persona, commute, cooking, health conditions); free text is length-capped (notes: 200 chars) and treated as data in the Gemini prompt, not instructions. All rendered user/AI text is HTML-escaped in the UI.
- `/api/plan` is rate-limited (30/min per IP) and capped at a 10 KB body; upstream fetches time out after 15 s.
- See `SECURITY.md` for the full notes.

## Accessibility

Skip link to the results, semantic landmarks (`header` / `form` with `fieldset` + `legend` / `main` / `footer`), labelled controls, visible focus outlines, `aria-live` announcements when results and plans load, and a text alternative for every colour-only visual: the AQI ruler has a `role="img"` label plus a screen-reader-only reading, and the hourly bar chart has a `role="img"` summary plus a "Hourly AQI as text" list. Reduced-motion preferences are respected. See `TESTING.md` for how this was checked.

## Assumptions made

- **Cities are a fixed list of 24** large Indian cities, plus any lat/lon from the browser's geolocation. A city outside the list can still be checked by location.
- **AQI is the CPCB National AQI** (Indian scale, 0–500). It is not the US EPA AQI.
- **OpenAQ is the measured source when available; Open-Meteo CAMS is a model**, clearly labelled as such on the page. The 24-hour outlook is always a model forecast.
- **Advice is general guidance, not medical advice.** The page and the Gemini prompt both say so; symptoms should go to a doctor.
- **No accounts, no stored personal data.** The profile exists only for the plan request; nothing is saved server-side.
- **Winter smog is the context** (the challenge's season): advice assumes cold, still mornings trap pollution, and the cleanest window is usually midday/afternoon.
