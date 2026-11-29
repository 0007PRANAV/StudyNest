// POST /api/push-subscribe  { subscription: { endpoint, keys: { p256dh, auth } } }
// DELETE /api/push-subscribe { endpoint }
// Stores/removes the signed-in user's own browser push subscription (RLS enforced).

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'POST, DELETE, OPTIONS');
    res.end();
    return;
  }
  if (req.method !== 'POST' && req.method !== 'DELETE') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ ok: false, error: 'Invalid JSON body' });

  const who = await verifyToken(req, res);
  if (!who) return;
  const uid = String(who.user.id || '').slice(0, 128);

  const endpoint = String((req.method === 'POST' ? (body.subscription && body.subscription.endpoint) : body.endpoint) || '').trim();
  if (!validEndpoint(endpoint)) return res.status(400).json({ ok: false, error: 'A valid https push endpoint is required' });

  const headers = {
    apikey: anonKey(),
    Authorization: 'Bearer ' + who.token,
    'Content-Type': 'application/json'
  };

  try {
    if (req.method === 'DELETE') {
      const r = await fetch(
        supabaseBase() + '/rest/v1/push_subscriptions?endpoint=eq.' + encodeURIComponent(endpoint) + '&user_id=eq.' + encodeURIComponent(uid),
        { method: 'DELETE', headers: { apikey: anonKey(), Authorization: 'Bearer ' + who.token } }
      );
      if (!r.ok) return res.status(502).json({ ok: false, error: 'Could not remove subscription' });
      return res.status(200).json({ ok: true });
    }

    const sub = body.subscription || {};
    const keys = sub.keys || {};
    const p256dh = String(keys.p256dh || '').trim();
    const auth = String(keys.auth || '').trim();
    if (!p256dh || !auth || p256dh.length > 256 || auth.length > 256) {
      return res.status(400).json({ ok: false, error: 'Subscription keys are missing or too long' });
    }
    headers.Prefer = 'resolution=merge-duplicates,on_conflict=endpoint';
    const r = await fetch(supabaseBase() + '/rest/v1/push_subscriptions', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        user_id: uid,
        endpoint: endpoint,
        p256dh: p256dh,
        auth: auth,
        updated_at: new Date().toISOString()
      })
    });
    if (!r.ok) return res.status(502).json({ ok: false, error: 'Could not save subscription' });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(503).json({ ok: false, error: 'Could not reach the database right now' });
  }
};

function validEndpoint(endpoint) {
  if (!endpoint || endpoint.length > 2048) return false;
  try { return new URL(endpoint).protocol === 'https:'; } catch (e) { return false; }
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
