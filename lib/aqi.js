// CPCB National AQI sub-index, computed in code — never by the LLM.
// Breakpoints are CPCB's (ug/m3, CO in mg/m3). Pure functions, fully unit-tested.
'use strict';

const LIM = {
  pm25: [30, 60, 90, 120, 250, 380],
  pm10: [50, 100, 250, 350, 430, 600],
  no2: [40, 80, 180, 280, 400, 800],
  so2: [40, 80, 380, 800, 1600, 2400],
  o3: [50, 100, 168, 208, 748, 1000],
  co: [1, 2, 10, 17, 34, 50],
};
const IL = [0, 51, 101, 201, 301, 401];
const IH = [50, 100, 200, 300, 400, 500];

const CATS = [
  [50, 'Good', '#3f9b4a', 'Minimal impact.'],
  [100, 'Satisfactory', '#8fb32f', 'Minor breathing discomfort to sensitive people.'],
  [200, 'Moderate', '#c9a400', 'Breathing discomfort to people with lung disease such as asthma, and discomfort to people with heart disease, children and older adults.'],
  [300, 'Poor', '#e07b00', 'Breathing discomfort to most people on prolonged exposure.'],
  [400, 'Very Poor', '#d63a2f', 'Respiratory illness on prolonged exposure.'],
  [500, 'Severe', '#9b2118', 'Affects healthy people and seriously impacts those with existing diseases.'],
];

/** Sub-index for one pollutant, or null when the value is missing/invalid. */
function sub(pollutant, concentration) {
  const limits = LIM[pollutant];
  if (!limits || concentration == null || Number.isNaN(Number(concentration))) return null;
  const c = Math.max(0, Number(concentration));
  let i = limits.findIndex((x) => c <= x);
  if (i < 0) i = 5;
  const lo = i ? limits[i - 1] : 0;
  return Math.round(IL[i] + ((Math.min(c, limits[i]) - lo) * (IH[i] - IL[i])) / (limits[i] - lo));
}

/**
 * Overall AQI for a set of pollutant concentrations.
 * Returns { aqi, main } for the worst pollutant, or null when nothing is usable.
 */
function aqi(concentrations) {
  if (!concentrations || typeof concentrations !== 'object') return null;
  let best = null;
  for (const p of Object.keys(concentrations)) {
    const s = sub(p, concentrations[p]);
    if (s != null && (!best || s > best.aqi)) best = { aqi: s, main: p };
  }
  return best;
}

/** Category (name, colour, CPCB health note) for an AQI value. */
function category(aqiValue) {
  const a = Number(aqiValue);
  if (Number.isNaN(a)) return { name: 'Unknown', color: '#566574', health: 'No air quality reading is available.' };
  const found = CATS.find(([max]) => a <= max) || CATS[5];
  return { name: found[1], color: found[2], health: found[3] };
}

/** Haversine distance in km between two lat/lon points. */
function kmBetween(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  return 6371 * 2 * Math.asin(Math.sqrt(
    Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2,
  ));
}

module.exports = { LIM, CATS, sub, aqi, category, kmBetween };
