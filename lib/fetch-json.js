// Small fetch helper: 15s timeout, and the upstream status + a short error body
// in the thrown error so failures are diagnosable without leaking a full payload.
'use strict';

async function fetchJson(url, options = {}) {
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(15000) });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`${res.status} ${url.split('?')[0]} ${text.slice(0, 300)}`);
  }
  return res.json();
}

module.exports = { fetchJson };
