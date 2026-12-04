/**
 * Approximate place (city, country) for an IP address, for the Access history screen only.
 * Uses the free ipwho.is service over HTTPS at the moment an admin opens the screen, never at
 * sign-in. Results are cached in memory. A VPN, a mobile network or a shared office line can make
 * the place wrong, so it is shown as "approximate". Set GEO_LOOKUP=off to disable.
 */
const cache = new Map();
const MAX_NEW_PER_CALL = 30;

function isPublic(ip) {
  if (!ip || typeof ip !== 'string') return false;
  const v = ip.replace(/^::ffff:/, '');
  if (v === '::1' || /^(fc|fd|fe80)/i.test(v)) return false;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v)) {
    const [a, b] = v.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  return true;
}

async function lookupOne(ip, fetchImpl) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2500);
  try {
    const r = await fetchImpl(`https://ipwho.is/${encodeURIComponent(ip.replace(/^::ffff:/, ''))}?fields=success,city,region,country`, { signal: ctl.signal });
    const j = await r.json();
    if (!j || j.success === false) return null;
    const place = [j.city, j.country].filter(Boolean).join(', ');
    return place || null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Returns { [ip]: 'Serrekunda, Gambia' | 'Private network' | null } for the given addresses. */
async function placesFor(ips, fetchImpl = globalThis.fetch) {
  const out = {};
  const todo = [];
  for (const ip of [...new Set((ips || []).filter(Boolean))]) {
    if (!isPublic(ip)) { out[ip] = 'Private network'; continue; }
    if (cache.has(ip)) { out[ip] = cache.get(ip); continue; }
    out[ip] = null;
    if (process.env.GEO_LOOKUP !== 'off' && typeof fetchImpl === 'function' && todo.length < MAX_NEW_PER_CALL) todo.push(ip);
  }
  await Promise.all(todo.map(async (ip) => {
    const p = await lookupOne(ip, fetchImpl);
    if (p) { cache.set(ip, p); out[ip] = p; }
  }));
  return out;
}

module.exports = { placesFor, isPublic, _cache: cache };
