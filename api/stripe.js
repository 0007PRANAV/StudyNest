// POST /api/stripe — Stripe webhook (signature verified, no user session).
// Keeps public.entitlements in sync with Checkout, subscriptions and failed payments.
// Requires STRIPE_WEBHOOK_SECRET; uses SUPABASE_SERVICE_ROLE_KEY for writes when available.

const crypto = require('crypto');

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Stripe-Signature');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.end();
    return;
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  // Vercel parses JSON bodies before the handler runs. Keep the raw text when we
  // receive a Buffer/string (Stripe signs the exact bytes); only reconstruct with
  // JSON.stringify if an object was already parsed for us.
  let raw;
  if (Buffer.isBuffer(req.body)) raw = req.body.toString('utf8');
  else if (typeof req.body === 'string') raw = req.body;
  else if (req.body && typeof req.body === 'object') raw = JSON.stringify(req.body);
  else raw = '';

  const secret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!verifySignature(String(req.headers['stripe-signature'] || ''), raw, secret)) {
    return res.status(400).json({ ok: false, error: 'Invalid webhook signature' });
  }

  let event = null;
  try { event = JSON.parse(raw); } catch (e) { return res.status(400).json({ ok: false, error: 'Invalid webhook signature' }); }
  if (!event || typeof event !== 'object' || !event.type) return res.status(200).json({ ok: true, received: true, ignored: true });

  // Always acknowledge quickly: a slow/rejected webhook makes Stripe retry forever.
  try {
    const handled = await applyEvent(event);
    return res.status(200).json({ ok: true, received: true, handled: !!handled, type: String(event.type).slice(0, 120) });
  } catch (e) {
    return res.status(200).json({ ok: true, received: true, handled: false });
  }
};

async function applyEvent(event) {
  const obj = (event.data && event.data.object) || {};
  const type = String(event.type);

  if (type === 'checkout.session.completed') {
    const uid = firstValue(obj.client_reference_id, meta(obj, 'user_id'));
    if (!uid) return false;
    const row = { user_id: uid, status: 'active', updated_at: new Date().toISOString() };
    const plan = meta(obj, 'plan');
    if (plan) row.plan = plan;
    const customer = idOf(obj.customer);
    if (customer) row.stripe_customer_id = customer;
    const sub = obj.subscription;
    if (sub) row.stripe_subscription_id = idOf(sub);
    // Some payloads embed the subscription object; take its period end when present.
    const periodEnd = periodEndOf(sub) || periodEndOf(obj);
    if (periodEnd) row.current_period_end = periodEnd;
    return await upsert(row);
  }

  if (type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    const uid = meta(obj, 'user_id') || await findUidByCustomer(idOf(obj.customer));
    if (!uid) return false;
    const row = { user_id: uid, status: type === 'customer.subscription.deleted' ? 'canceled' : mapStatus(obj.status), updated_at: new Date().toISOString() };
    const plan = meta(obj, 'plan');
    if (plan) row.plan = plan;
    const customer = idOf(obj.customer);
    if (customer) row.stripe_customer_id = customer;
    if (obj.id) row.stripe_subscription_id = String(obj.id).slice(0, 128);
    const periodEnd = periodEndOf(obj);
    if (periodEnd) row.current_period_end = periodEnd;
    return await upsert(row);
  }

  if (type === 'invoice.payment_failed') {
    const uid = meta(obj, 'user_id') || await findUidByCustomer(idOf(obj.customer));
    if (!uid) return false;
    const row = { user_id: uid, status: 'past_due', updated_at: new Date().toISOString() };
    const customer = idOf(obj.customer);
    if (customer) row.stripe_customer_id = customer;
    if (obj.subscription) row.stripe_subscription_id = idOf(obj.subscription);
    return await upsert(row);
  }

  return false;
}

function mapStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'active' || s === 'trialing') return 'active';
  if (s === 'past_due') return 'past_due';
  if (s === 'canceled' || s === 'unpaid') return 'canceled';
  return s || 'active';
}
function meta(obj, key) {
  const m = obj.metadata;
  const v = m && m[key];
  return v ? String(v).slice(0, 128) : '';
}
function firstValue(a, b) { const v = a || b; return v ? String(v).slice(0, 128) : ''; }
function idOf(v) { if (!v) return ''; return typeof v === 'object' ? String(v.id || '') : String(v); }
function periodEndOf(obj) {
  if (!obj || typeof obj !== 'object') return '';
  const v = obj.current_period_end;
  if (v == null || v === '') return '';
  const n = Number(v);
  return Number.isFinite(n) ? n : String(v).slice(0, 64);
}

function adminKey() {
  // Service role allows webhook writes without an end-user session. When it is
  // not configured, fall back to the public anon key (RLS must permit the write).
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON).trim();
}
function supabaseBase() {
  return String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL).trim().replace(/\/+$/, '');
}

async function upsert(row) {
  const r = await fetch(supabaseBase() + '/rest/v1/entitlements', {
    method: 'POST',
    headers: {
      apikey: adminKey(),
      Authorization: 'Bearer ' + adminKey(),
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,on_conflict=user_id'
    },
    body: JSON.stringify(row)
  });
  return r.ok;
}

async function findUidByCustomer(customerId) {
  if (!customerId) return '';
  try {
    const r = await fetch(
      supabaseBase() + '/rest/v1/entitlements?select=user_id&stripe_customer_id=eq.' + encodeURIComponent(customerId) + '&limit=1',
      { headers: { apikey: adminKey(), Authorization: 'Bearer ' + adminKey() } }
    );
    if (!r.ok) return '';
    const rows = await safeJson(r);
    return rows && rows[0] && rows[0].user_id ? String(rows[0].user_id).slice(0, 128) : '';
  } catch (e) { return ''; }
}

function verifySignature(header, raw, secret) {
  if (!header || !secret) return false;
  const values = {};
  for (const part of String(header).split(',')) {
    const i = part.indexOf('=');
    if (i > 0) values[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  const t = values.t;
  if (!t || !/^\d+$/.test(t)) return false;
  // Reject replays: Stripe's recommended tolerance is five minutes.
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > 300) return false;
  const expected = crypto.createHmac('sha256', secret).update(t + '.' + raw).digest();
  const signatures = Object.keys(values).filter(k => k === 'v1' || k.startsWith('v1[')).map(k => values[k]);
  if (!signatures.length) return false;
  return signatures.some(sig => {
    let provided;
    try { provided = Buffer.from(sig, 'hex'); } catch (e) { return false; }
    return provided.length === expected.length && crypto.timingSafeEqual(provided, expected);
  });
}
async function safeJson(r) { try { return await r.json(); } catch (e) { return null; } }
