// LS Receipt visitor log relay. The browser posts POST /api/visit (same origin,
// proxied by nginx); this server adds the user agent and IP and forwards the
// event to ORVA Connected Apps with the app's ingest key, which never reaches
// the browser. No accounts, no cookies, nothing stored here.
//
// Env (/opt/receipt/.env.visit, mode 600):
//   ORVA_INGEST_URL=https://orva.febro.id/api/connected/ingest
//   ORVA_APP_KEY=orvaapp_…
//   RECEIPT_VISIT_PORT=3102
import http from 'node:http';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../.env.visit', import.meta.url));
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
const PORT = Number(process.env.RECEIPT_VISIT_PORT || 3102);
const INGEST = process.env.ORVA_INGEST_URL || 'https://orva.febro.id/api/connected/ingest';
const KEY = process.env.ORVA_APP_KEY || '';
const ORIGIN = process.env.RECEIPT_ORIGIN || 'https://receipt.febro.id';
if (!KEY) console.warn('ORVA_APP_KEY is not set: visits are accepted but not logged.');

const KINDS = new Set(['register', 'visit', 'action', 'rename']);
const hits = new Map();
function limited(ip) {
  const now = Date.now(); const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60000)) hits.delete(k);
  return list.length > 40;
}
const send = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(body ? JSON.stringify(body) : ''); };
const str = (v, n) => String(v ?? '').slice(0, n);

export const server = http.createServer(async (req, res) => {
  if (req.url === '/api/health') return send(res, 200, { status: 'ok', logging: !!KEY });
  if (req.url !== '/api/visit') return send(res, 404, { error: 'Not found' });
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const origin = req.headers.origin;
  if (origin && origin !== ORIGIN && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return send(res, 403, { error: 'Origin not allowed' });
  const ip = String(req.headers['x-real-ip'] || req.socket.remoteAddress || '');
  if (limited(ip)) return send(res, 429, { error: 'Too many requests' });
  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 4000) return send(res, 413, { error: 'Too large' }); }
  let b;
  try { b = JSON.parse(raw); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
  if (!b || !KINDS.has(b.kind) || !/^[A-Za-z0-9_-]{8,64}$/.test(String(b.visitor_uid || ''))) return send(res, 422, { error: 'Invalid event' });
  send(res, 204);
  if (!KEY) return;
  const event = { kind: b.kind, visitor_uid: b.visitor_uid, name: str(b.name, 120), path: str(b.path, 300), detail: str(b.detail, 300), referrer: str(b.referrer, 300),
    screen: str(b.screen, 20), language: str(b.language, 20), timezone: str(b.timezone, 60), user_agent: str(req.headers['user-agent'], 500), ip };
  try {
    const r = await fetch(INGEST, { method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(event), signal: AbortSignal.timeout(8000) });
    if (!r.ok && r.status !== 202) console.error(`ORVA ingest ${r.status}: ${(await r.text()).slice(0, 200)}`);
  } catch (e) { console.error('ORVA ingest failed:', e.message); }
});

// Listens unless imported by a test (RECEIPT_VISIT_NO_LISTEN=1); pm2 runs it through its own wrapper.
if (!process.env.RECEIPT_VISIT_NO_LISTEN) {
  server.listen(PORT, '127.0.0.1', () => console.log(`LS Receipt visitor relay on 127.0.0.1:${PORT}`));
}
