// POST /api/portal
// Opens the Stripe customer billing portal for the signed-in StudyNest user.
// The Stripe customer id is read from public.entitlements with the USER's token (RLS).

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
  if (body && typeof body !== 'object') return res.status(400).json({ ok: false, error: 'Invalid JSON body' });

  const who = await verifyToken(req, res);
  if (!who) return;

  const secret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (!secret) return res.status(503).json({ ok: false, error: 'Billing is being enabled; email pranav.websitedev@gmail.com for founding-member access.' });

  const uid = String(who.user.id || '').slice(0, 128);
  let customerId = '';
  try {
    const lookup = await fetch(
      supabaseBase() + '/rest/v1/entitlements?select=stripe_customer_id&user_id=eq.' + encodeURIComponent(uid) + '&limit=1',
      { headers: { apikey: anonKey(), Authorization: 'Bearer ' + who.token } }
    );
    if (!lookup.ok) return res.status(502).json({ ok: false, error: 'Could not read your billing profile' });
    const rows = await safeJson(lookup);
    if (rows && rows[0] && rows[0].stripe_customer_id) customerId = String(rows[0].stripe_customer_id);
  } catch (e) {
    return res.status(503).json({ ok: false, error: 'Could not read your billing profile right now' });
  }
  if (!/^cus_[A-Za-z0-9_]+$/.test(customerId)) {
    return res.status(400).json({ ok: false, error: 'No billing account is linked to your profile yet. Complete a checkout first.' });
  }

  const app = String(process.env.APP_URL || APP_FALLBACK).trim().replace(/\/+$/, '');
  const form = new URLSearchParams();
  form.set('customer', customerId);
  form.set('return_url', app + '/?billing=done');

  try {
    const r = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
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
  if (!raw || /(sk_|rk_|pk_|whsec_|eyJ|Bearer|apikey|password|secret)/i.test(raw)) return 'HTTP ' + status;
  return raw.replace(/[\r\n\x00-\x1f]/g, ' ').slice(0, 240);
}
async function safeJson(r) { try { return await r.json(); } catch (e) { return null; } }
