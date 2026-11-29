// Live air data. Two sources, in priority order:
//  1. OpenAQ v3 — government monitors incl. CPCB (needs OPENAQ_API_KEY), fresh (<3h).
//  2. Open-Meteo Air Quality (CAMS model, no key) + forecast + weather — always available.
// Results are cached 5 minutes per city so a refresh storm never hammers the upstreams.
'use strict';

const { fetchJson } = require('./fetch-json');
const { aqi, category, kmBetween } = require('./aqi');

const cache = new Map();
function clearCache() { cache.clear(); }

async function openaq(city) {
  const apiKey = process.env.OPENAQ_API_KEY;
  if (!apiKey) return null;
  const headers = { 'X-API-Key': apiKey };
  const list = await fetchJson(
    `https://api.openaq.org/v3/locations?coordinates=${city.lat},${city.lon}&radius=25000&limit=100`,
    { headers },
  );
  const near = list.results
    .filter((l) => l.datetimeLast && Date.now() - Date.parse(l.datetimeLast.utc) < 3 * 36e5
      && l.sensors?.some((s) => /^pm(25|10)$/.test(s.parameter.name)))
    .map((l) => ({ l, d: kmBetween(city.lat, city.lon, l.coordinates.latitude, l.coordinates.longitude) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 3);

  for (const { l, d } of near) {
    const latest = await fetchJson(`https://api.openaq.org/v3/locations/${l.id}/latest`, { headers }).catch(() => null);
    if (!latest) continue;
    const conc = {};
    let time = 0;
    for (const r of latest.results) {
      const sensor = l.sensors.find((s) => s.id === r.sensorsId);
      if (!sensor) continue;
      const name = sensor.parameter.name;
      const unit = (sensor.parameter.units || '').toLowerCase();
      let value = r.value;
      // Normalise everything to ug/m3 (CO to mg/m3) before the CPCB calculation.
      if (name === 'co') value = unit.includes('ppm') ? value * 1.145 : unit.includes('g/m') ? value / 1000 : value;
      else if (unit === 'ppb') value *= { no2: 1.88, so2: 2.62, o3: 1.96 }[name] || 1;
      conc[name] = value;
      time = Math.max(time, Date.parse(r.datetime.utc));
    }
    if (aqi(conc) && (conc.pm25 != null || conc.pm10 != null)) {
      return { conc, time: new Date(time).toISOString(), station: l.name, km: d.toFixed(1), provider: l.provider?.name };
    }
  }
  return null;
}

async function getAir(city) {
  const hit = cache.get(city.name);
  if (hit && Date.now() - hit.at < 3e5) return hit.v;

  const q = `latitude=${city.lat}&longitude=${city.lon}&timezone=Asia%2FKolkata`;
  const [aq, weather] = await Promise.all([
    fetchJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone&hourly=pm10,pm2_5&forecast_hours=24`),
    fetchJson(`https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,relative_humidity_2m,wind_speed_10m`).catch(() => null),
  ]);
  const k = aq.current;
  const model = {
    pm25: k.pm2_5, pm10: k.pm10, no2: k.nitrogen_dioxide,
    so2: k.sulphur_dioxide, o3: k.ozone, co: k.carbon_monoxide / 1000,
  };
  const measured = await openaq(city).catch(() => null);
  const conc = measured ? measured.conc : model;
  const a = aqi(conc);
  if (!a) throw new Error('No usable pollutant reading for this city');

  const hourly = aq.hourly.time
    .map((t, i) => ({ t: `${t}:00+05:30`, aqi: aqi({ pm25: aq.hourly.pm2_5[i], pm10: aq.hourly.pm10[i] })?.aqi }))
    .filter((h) => h.aqi != null);

  let outlook = null;
  if (hourly.length >= 3) {
    let lo = 0; let hi = 0; let lowest = 1e9; let highest = -1;
    for (let i = 0; i + 3 <= hourly.length; i++) {
      const mean = (hourly[i].aqi + hourly[i + 1].aqi + hourly[i + 2].aqi) / 3;
      if (mean < lowest) { lowest = mean; lo = i; }
      if (mean > highest) { highest = mean; hi = i; }
    }
    outlook = {
      cleanest_3h: { from: hourly[lo].t, avg_aqi: Math.round(lowest) },
      worst_3h: { from: hourly[hi].t, avg_aqi: Math.round(highest) },
    };
  }

  const value = {
    city: city.name, aqi: a.aqi, main: a.main, ...category(a.aqi), conc, hourly, outlook,
    source: measured
      ? { name: 'OpenAQ (government monitors incl. CPCB)', detail: `${measured.station}, ${measured.km} km from city centre`, kind: 'measured', url: 'https://openaq.org' }
      : { name: 'Open-Meteo Air Quality (CAMS model)', detail: 'Gridded model estimate for the city centre, not a ground monitor', kind: 'model', url: 'https://open-meteo.com' },
    time: measured ? measured.time : `${k.time}:00+05:30`,
    fetchedAt: new Date().toISOString(),
    weather: weather && {
      temp_c: weather.current.temperature_2m,
      humidity_pct: weather.current.relative_humidity_2m,
      wind_kmh: weather.current.wind_speed_10m,
    },
  };
  cache.set(city.name, { at: Date.now(), v: value });
  return value;
}

module.exports = { getAir, openaq, clearCache };
