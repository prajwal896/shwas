// City list and personas. One place to change them; the API and UI both read from here.
'use strict';

const CITIES = [
  ['Delhi', 28.6139, 77.209], ['Mumbai', 19.076, 72.8777], ['Pune', 18.5204, 73.8567],
  ['Pimpri-Chinchwad', 18.6298, 73.7997], ['Kolkata', 22.5726, 88.3639], ['Chennai', 13.0827, 80.2707],
  ['Bengaluru', 12.9716, 77.5946], ['Hyderabad', 17.385, 78.4867], ['Ahmedabad', 23.0225, 72.5714],
  ['Lucknow', 26.8467, 80.9462], ['Kanpur', 26.4499, 80.3319], ['Patna', 25.5941, 85.1376],
  ['Jaipur', 26.9124, 75.7873], ['Chandigarh', 30.7333, 76.7794], ['Ludhiana', 30.901, 75.8573],
  ['Gurugram', 28.4595, 77.0266], ['Noida', 28.5355, 77.391], ['Ghaziabad', 28.6692, 77.4538],
  ['Varanasi', 25.3176, 82.9739], ['Bhopal', 23.2599, 77.4126], ['Indore', 22.7196, 75.8577],
  ['Nagpur', 21.1458, 79.0882], ['Raipur', 21.2514, 81.6296], ['Guwahati', 26.1445, 91.7362],
].map(([name, lat, lon]) => ({ name, lat, lon }));

const PERSONAS = [
  'Working professional with a daily commute',
  'Family with young children',
  'Senior citizen',
  'Student',
  'Outdoor or gig worker',
];

const COMMUTE_MODES = ['Two-wheeler', 'Car', 'Metro or bus', 'Auto or e-rickshaw', 'Walk or cycle', 'Mostly work or study from home'];
const COOKING_FUELS = ['LPG', 'Piped gas', 'Induction', 'Wood, coal or biomass'];
const HEALTH_CONDITIONS = ['asthma or other lung condition', 'heart condition', 'pregnancy'];

function findCity(name) {
  if (typeof name !== 'string') return undefined;
  return CITIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
}

module.exports = { CITIES, PERSONAS, COMMUTE_MODES, COOKING_FUELS, HEALTH_CONDITIONS, findCity };
