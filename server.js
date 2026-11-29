// Shwas — AI Urban Air Quality Assistant. Zero dependencies, needs Node 18+.
//
// Run:  node server.js          (reads .env in this folder, serves http://localhost:3000)
// Test: npm test                (Node's built-in test runner, no install needed)
//
// The real work lives in lib/: aqi.js (CPCB maths), air.js (live data),
// gemini.js (AI advice), fallback.js (offline advice), handler.js (HTTP).
// This file only loads .env and starts the server.
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    const value = match && match[2].replace(/^["']|["']$/g, '');
    if (value && !process.env[match[1]]) process.env[match[1]] = value;
  }
} catch {
  // No .env file: the app still runs on the no-key Open-Meteo model + fallback advice.
}

const handler = require('./lib/handler');
const PORT = process.env.PORT || 3000;

module.exports = handler;

if (require.main === module) {
  http.createServer(handler).listen(PORT, () => console.log(
    `Shwas running at http://localhost:${PORT}  (Gemini: ${process.env.GEMINI_API_KEY ? 'on' : 'OFF'}, OpenAQ: ${process.env.OPENAQ_API_KEY ? 'on' : 'off, using Open-Meteo'})`,
  ));
}
