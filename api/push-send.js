// POST /api/push-send  { title, body, url, toUid? }
// Sends Web Push notifications to the signed-in user's own browser subscriptions.
// Implemented with Node built-in crypto only — no web-push dependency.
//
// RFC 8188 (aes128gcm) in brief:
//   1. ECDH P-256 between an ephemeral application server key and the browser key.
//   2. HKDF-SHA256(auth_secret, shared_secret, "WebPush: info\0" || ua_public || as_public)
//      produces the input keying material for this subscription.
//   3. HKDF-SHA256(random salt, IKM) produces the content encryption key (CEK) and
//      the 96-bit nonce, using the "Content-Encoding: aes128gcm\0" / ": nonce\0" labels.
//   4. The payload is padded and delimited with 0x02, encrypted with AES-128-GCM,
//      and prefixed by salt || record size || key id length || ephemeral public key.
// VAPID is an ES256 JWT signed with the private key and sent in Authorization.

const crypto = require('crypto');

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';
const SUBJECT_FALLBACK = 'mailto:pranav.websitedev@gmail.com';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.end();
    return;
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ ok: false, error: 'Invalid JSON body' });

  const who = await verifyToken(req, res);
  if (!who) return;

  const vapidPublic = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  if (!vapidPublic || !vapidPrivate) return res.status(200).json({ ok: false, skipped: true });

  let privateKey;
  try { privateKey = loadPrivateKey(vapidPrivate); }
  catch (e) { return res.status(200).json({ ok: false, error: 'Push is misconfigured' }); }

  const title = String(body.title || 'StudyNest').slice(0, 120);
  const text = String(body.body || '').slice(0, 500);
  const url = String(body.url || '/').slice(0, 500);
  const subject = String(process.env.VAPID_SUBJECT || SUBJECT_FALLBACK).trim() || SUBJECT_FALLBACK;
  const payload = JSON.stringify({ title: title, body: text, url: url, badge: '/icon-192.png' });

  // toUid is accepted for API compatibility; delivery stays limited to the
  // caller's own subscriptions (read with the user's bearer token / RLS).
  const uid = String(who.user.id || '').slice(0, 128);
  let rows = [];
  try {
    const r = await fetch(
      supabaseBase() + '/rest/v1/push_subscriptions?select=endpoint,p256dh,auth&user_id=eq.' + encodeURIComponent(uid),
      { headers: { apikey: anonKey(), Authorization: 'Bearer ' + who.token } }
    );
    if (!r.ok) return res.status(502).json({ ok: false, error: 'Could not read push subscriptions' });
    rows = (await safeJson(r)) || [];
  } catch (e) {
    return res.status(503).json({ ok: false, error: 'Could not reach the database right now' });
  }
  if (!Array.isArray(rows)) rows = [];

  const results = [];
  let sent = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      const endpoint = String((row && row.endpoint) || '').trim();
      if (!validEndpoint(endpoint)) throw new Error('Invalid endpoint');
      const r = await sendOne(endpoint, String((row && row.p256dh) || ''), String((row && row.auth) || ''), payload, privateKey, vapidPublic, subject);
      if (r.ok) sent++;
      else { failed++; results.push({ ok: false, error: String(r.error || 'Send failed').slice(0, 160) }); }
    } catch (e) {
      failed++;
      results.push({ ok: false, error: String((e && e.message) || 'Send failed').slice(0, 160) });
    }
  }
  return res.status(200).json({ ok: true, sent: sent, failed: failed, total: rows.length, results: results });
};

function validEndpoint(endpoint) {
  if (!endpoint || endpoint.length > 2048) return false;
  try { return new URL(endpoint).protocol === 'https:'; } catch (e) { return false; }
}
function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function unb64u(s) { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }

function loadPrivateKey(input) {
  const s = String(input || '').trim();
  if (s.indexOf('BEGIN') >= 0) return crypto.createPrivateKey(s); // PEM (SEC1 or PKCS#8)
  const raw = unb64u(s);
  if (raw.length !== 32) throw new Error('Invalid VAPID private key length');
  // Wrap the raw P-256 scalar in a minimal SEC1 DER key; Node derives the public point.
  const der = Buffer.concat([
    Buffer.from([0x30, 0x31, 0x02, 0x01, 0x01, 0x04, 0x20]),
    raw,
    Buffer.from([0xa0, 0x0a, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07])
  ]);
  return crypto.createPrivateKey({ key: der, format: 'der', type: 'sec1' });
}

function vapidJwt(endpoint, privateKey, subject) {
  const aud = new URL(endpoint).origin;
  const input = b64u(JSON.stringify({ alg: 'ES256', typ: 'JWT' })) + '.' + b64u(JSON.stringify({
    aud: aud,
    exp: Math.floor(Date.now() / 1000) + 43200,
    sub: subject
  }));
  const sig = crypto.sign('SHA256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return input + '.' + b64u(sig);
}

function hkdfExtract(salt, ikm) { return crypto.createHmac('sha256', salt).update(ikm).digest(); }
function hkdfExpand(prk, info, length) {
  let t = Buffer.alloc(0);
  let out = Buffer.alloc(0);
  for (let counter = 1; out.length < length; counter++) {
    t = crypto.createHmac('sha256', prk).update(Buffer.concat([t, Buffer.from(info), Buffer.from([counter])])).digest();
    out = Buffer.concat([out, t]);
  }
  return out.slice(0, length);
}

function encryptPayload(plainText, p256dh, auth) {
  const uaPublic = unb64u(p256dh);
  const authSecret = unb64u(auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length < 16) throw new Error('Invalid subscription key');

  const uaKey = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: b64u(uaPublic.subarray(1, 33)), y: b64u(uaPublic.subarray(33, 65)) },
    format: 'jwk'
  });
  const ephemeral = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = ephemeral.publicKey.export({ format: 'jwk' });
  const asPublic = Buffer.concat([Buffer.from([4]), unb64u(jwk.x), unb64u(jwk.y)]);
  const shared = crypto.diffieHellman({ privateKey: ephemeral.privateKey, publicKey: uaKey });

  // RFC 8291: auth is the HKDF salt, the ECDH secret is the IKM.
  const info = Buffer.concat([Buffer.from('WebPush: info\0', 'utf8'), uaPublic, asPublic]);
  const ikm = hkdfExpand(hkdfExtract(authSecret, shared), info, 32);

  // RFC 8188: a fresh 16-byte salt seeds the record key schedule.
  const salt = crypto.randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12);

  const plain = Buffer.from(plainText, 'utf8');
  const recordSize = 4096;
  if (plain.length >= recordSize) throw new Error('Payload too large');
  const padded = Buffer.alloc(recordSize);
  plain.copy(padded, 0);
  padded[plain.length] = 0x02; // padding delimiter; remaining bytes stay zero
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(padded), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.alloc(16 + 4 + 1 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(ciphertext.length + tag.length, 16);
  header[20] = asPublic.length;
  asPublic.copy(header, 21);
  return Buffer.concat([header, ciphertext, tag]);
}

async function sendOne(endpoint, p256dh, auth, payload, privateKey, vapidPublic, subject) {
  const encrypted = encryptPayload(payload, p256dh, auth);
  const jwt = vapidJwt(endpoint, privateKey, subject);
  const r = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      'Crypto-Key': 'p256ecdsa=' + vapidPublic,
      Authorization: 'WebPush ' + jwt,
      TTL: '60',
      Urgency: 'normal'
    },
    body: encrypted
  });
  if (!r.ok) return { ok: false, error: 'HTTP ' + r.status };
  return { ok: true };
}

function supabaseBase() {
  return String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL).trim().replace(/\/+$/, '');
}
function anonKey() {
  return String(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON).trim();
}
async function verifyToken(req, res) {
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) { res.status(401).json({ ok: false, error: 'Sign in required' }); return null; }
  try {
    const r = await fetch(supabaseBase() + '/auth/v1/user', { headers: { apikey: anonKey(), Authorization: 'Bearer ' + token } });
    if (!r.ok) { res.status(401).json({ ok: false, error: 'Session expired' }); return null; }
    const user = await safeJson(r);
    if (!user || !user.id) { res.status(401).json({ ok: false, error: 'Session expired' }); return null; }
    return { token: token, user: user };
  } catch (e) {
    res.status(503).json({ ok: false, error: 'Could not verify session right now' });
    return null;
  }
}
async function safeJson(r) { try { return await r.json(); } catch (e) { return null; } }
