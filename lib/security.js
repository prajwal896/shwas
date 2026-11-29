// Security headers + a light in-memory rate limit for the AI endpoint.
// Zero dependencies: headers are set explicitly so they work identically
// on plain Node and on Vercel serverless functions.
'use strict';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(self), camera=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

// The page loads Google Fonts; nothing else remote is allowed to run.
const PAGE_CSP = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "script-src 'self' 'unsafe-inline'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "frame-ancestors 'none'",
  "base-uri 'self'",
].join('; ');

function securityHeaders(isHtml) {
  return { ...SECURITY_HEADERS, 'Content-Security-Policy': isHtml ? PAGE_CSP : "default-src 'none'; frame-ancestors 'none'" };
}

// --- Rate limit: 30 AI plans per IP per minute. GETs (cities/air) are not limited,
// because they are cheap cached reads. State is per-process and resettable in tests. ---
const PLAN_LIMIT = 30;
const PLAN_WINDOW_MS = 60 * 1000;
const planHits = new Map(); // ip -> [timestamps]

function planRateLimited(ip) {
  const now = Date.now();
  const hits = (planHits.get(ip) || []).filter((t) => now - t < PLAN_WINDOW_MS);
  if (hits.length >= PLAN_LIMIT) return true;
  hits.push(now);
  planHits.set(ip, hits);
  return false;
}
function resetRateLimit() { planHits.clear(); }

module.exports = { securityHeaders, planRateLimited, resetRateLimit, PLAN_LIMIT };
