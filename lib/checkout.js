// POST /api/checkout  { plan: 'pro' | 'circle' }
// Creates a Stripe Checkout subscription session for a signed-in StudyNest user.
// Needs STRIPE_SECRET_KEY plus STRIPE_PRO_PRICE_ID / STRIPE_CIRCLE_PRICE_ID.

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';
const APP_FALLBACK = 'https://study-nest-ashen.vercel.app';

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

  const plan = String(body.plan || '').trim().toLowerCase();
  if (plan !== 'pro' && plan !== 'circle') return res.status(400).json({ ok: false, error: 'Plan must be "pro" or "circle"' });

  // Only signed-in StudyNest users may start a checkout.
  const who = await verifyToken(req, res);
  if (!who) return;

  const secret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  const priceId = String(process.env[plan === 'pro' ? 'STRIPE_PRO_PRICE_ID' : 'STRIPE_CIRCLE_PRICE_ID'] || '').trim();
  if (!secret || !priceId) {
    return res.status(503).json({ ok: false, error: 'Checkout is being enabled; email pranav.websitedev@gmail.com for founding-member access.' });
  }

  const app = String(process.env.APP_URL || APP_FALLBACK).trim().replace(/\/+$/, '');
  const uid = String(who.user.id || '').slice(0, 128);
  const form = new URLSearchParams();
  form.set('mode', 'subscription');
  form.set('success_url', app + '/?checkout=success&session_id={CHECKOUT_SESSION_ID}');
  form.set('cancel_url', app + '/?checkout=cancel');
  form.set('client_reference_id', uid);
  // A verified Supabase user normally has an email; omit the field if not, Stripe rejects empty values.
  if (who.user.email) form.set('customer_email', String(who.user.email).slice(0, 320));
  form.set('metadata[user_id]', uid);
  form.set('metadata[plan]', plan);
  form.set('line_items[0][price]', priceId);
  form.set('line_items[0][quantity]', '1');
  form.set('allow_promotion_codes', 'true');
  form.set('billing_address_collection', 'auto');

  try {
    const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString()
    });
    const j = await safeJson(r);
    if (!r.ok || !j || !j.url) return res.status(502).json({ ok: false, error: safeMessage(j, r.status) });
    return res.status(200).json({ ok: true, url: String(j.url) });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'Stripe is unavailable right now' });
  }
};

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
function safeMessage(j, status) {
  const raw = j && j.error && typeof j.error.message === 'string' ? j.error.message : '';
  // Never echo anything that looks like a key or token, and keep provider text short.
  if (!raw || /(sk_|rk_|pk_|whsec_|eyJ|Bearer|apikey|password|secret)/i.test(raw)) return 'HTTP ' + status;
  return raw.replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, 240);
}
async function safeJson(r) { try { return await r.json(); } catch (e) { return null; } }
