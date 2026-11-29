// Rule-based plan used only when Gemini is unreachable.
// It never invents numbers: every figure comes from the live `air` object passed in.
'use strict';

function fallback(air) {
  const bad = air.aqi > 200;
  const w = air.outlook;
  const item = (title, action, why, impact) => ({ title, action, why, impact });
  return {
    headline: `AQI is ${air.aqi} (${air.name}). Offline rule-based advice is shown because the AI service was unreachable.`,
    routine: [
      item(
        'Shift outdoor time to the cleanest window',
        w
          ? `Plan walks and errands for the cleanest hours (about ${w.cleanest_3h.avg_aqi} AQI) and avoid the worst 3 hours.`
          : 'Avoid early morning and late evening when smog is trapped near the ground.',
        'Pollutants build up when air is cold and still, so timing changes your dose.',
        'Lower particle intake and fewer irritation symptoms.',
      ),
      item(
        bad ? 'Prefer metro or bus over two-wheelers' : 'Keep trips short and combined',
        bad ? 'Use enclosed public transport and wear a fitted N95/FFP2 mask.' : 'Combine errands into one trip.',
        'Enclosed transport and fewer trips cut time spent in traffic-level pollution.',
        'Less exposure for you and fewer vehicle emissions overall.',
      ),
    ],
    indoor: [
      item(
        'Run the purifier with doors and windows shut',
        air.main ? 'Keep it on in the room you use most; ventilate only when outdoor air is cleaner.' : 'Ventilate when AQI is low.',
        'A HEPA filter removes fine particles only if outside air is not constantly entering.',
        'Indoor PM2.5 drops noticeably within an hour.',
      ),
      item(
        'Avoid indoor smoke sources',
        'Skip incense, burning wood or coal, and use the chimney or exhaust fan while cooking.',
        'Indoor combustion adds to what leaks in from outside.',
        'Lower indoor particle load.',
      ),
    ],
    sustainable: [
      item(
        'Choose public or shared transport',
        'Metro, bus or carpool for the daily commute.',
        'Fewer vehicles on the road means fewer tailpipe particles and gases.',
        'Cleaner street-level air and lower carbon emissions.',
      ),
    ],
  };
}

module.exports = { fallback };
