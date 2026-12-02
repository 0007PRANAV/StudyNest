// POST /api/notify  { to, subject, text }
// Sends an email through Brevo, Resend, or a generic webhook. Configure one or
// more of:
//   BREVO_API_KEY    + NOTIFY_FROM  (preferred: verify a sender, no domain needed)
//   RESEND_API_KEY   + NOTIFY_FROM  (best with a verified domain)
//   EMAIL_WEBHOOK_URL               (any endpoint that accepts { to, subject, text })
// Providers are tried in that order; if one rejects the send the next configured
// provider is tried before the request fails. If none are configured the endpoint
// returns { ok:false, skipped:true }, so in-app notifications still work.
//
// SUPABASE_URL / SUPABASE_ANON_KEY can be set in Vercel, but the public project
// settings are also built in below so email only needs ONE secret to go live.

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';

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

  const to = String(body.to || '').trim();
  const subject = String(body.subject || 'StudyNest').slice(0, 180);
  const text = String(body.text || '').slice(0, 8000);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return res.status(400).json({ ok: false, error: 'Invalid recipient email' });

  // Only signed-in StudyNest users may trigger an email (prevents an open relay).
  const url = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL).trim().replace(/\/+$/, '');
  const anon = String(process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON).trim();
  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return res.status(401).json({ ok: false, error: 'Sign in required' });
  try {
    const who = await fetch(url + '/auth/v1/user', { headers: { apikey: anon, Authorization: 'Bearer ' + token } });
    if (!who.ok) return res.status(401).json({ ok: false, error: 'Session expired' });
  } catch (e) {
    // A network failure here must not silently drop a moderation email.
    return res.status(503).json({ ok: false, error: 'Could not verify session right now' });
  }

  const from = process.env.NOTIFY_FROM || 'StudyNest <onboarding@resend.dev>';
  const resendKey = process.env.RESEND_API_KEY;
  const brevoKey = process.env.BREVO_API_KEY;
  const hook = process.env.EMAIL_WEBHOOK_URL;
  const html = emailHtml(subject, text);
  const failures = [];

  // Brevo first: a verified sender works without owning a domain.
  if (brevoKey) {
    try {
      const m = /<([^>]+)>/.exec(from);
      const senderEmail = (m ? m[1] : from).trim();
      const senderName = m ? from.replace(/<[^>]+>/, '').trim().replace(/^"|"$/g, '') || 'StudyNest' : 'StudyNest';
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to, name: 'StudyNest student' }],
          subject, htmlContent: html, textContent: text
        })
      });
      const j = await safeJson(r);
      if (r.ok) return res.status(200).json({ ok: true, provider: 'brevo', id: j && j.messageId });
      failures.push({ provider: 'brevo', error: (j && (j.message || j.code)) || ('HTTP ' + r.status) });
    } catch (e) {
      failures.push({ provider: 'brevo', error: e && e.message ? e.message : 'Brevo request failed' });
    }
  }

  if (resendKey) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + resendKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html })
      });
      const j = await safeJson(r);
      if (r.ok) return res.status(200).json({ ok: true, provider: 'resend', id: j && j.id });
      failures.push({ provider: 'resend', error: (j && (j.message || j.error)) || ('HTTP ' + r.status) });
    } catch (e) {
      failures.push({ provider: 'resend', error: e && e.message ? e.message : 'Resend request failed' });
    }
  }

  if (hook && /^https:\/\//.test(hook)) {
    try {
      const r = await fetch(hook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, text, html, from: 'StudyNest' })
      });
      if (r.ok) return res.status(200).json({ ok: true, provider: 'webhook' });
      failures.push({ provider: 'webhook', error: 'HTTP ' + r.status });
    } catch (e) {
      failures.push({ provider: 'webhook', error: e && e.message ? e.message : 'Webhook request failed' });
    }
  }

  if (failures.length) {
    return res.status(502).json({
      ok: false,
      provider: failures[0].provider,
      error: failures[0].error,
      attempts: failures
    });
  }
  return res.status(200).json({ ok: false, skipped: true, reason: 'No BREVO_API_KEY, RESEND_API_KEY or EMAIL_WEBHOOK_URL configured' });
};

function emailHtml(subject, text) {
  const body = String(text || '').split('\n').map(line => '<p style="margin:0 0 12px;line-height:1.6;">' + escapeHtml(line) + '</p>').join('');
  return `<!doctype html><html><body style="margin:0;background:#0f0f1a;padding:24px 12px;font-family:Segoe UI,system-ui,sans-serif;color:#e2e8f0;">
  <div style="max-width:560px;margin:auto;background:#16213e;border:1px solid rgba(0,245,200,.2);border-radius:18px;padding:26px;">
    <div style="font-size:20px;font-weight:800;color:#00f5c8;margin-bottom:18px;">📚 StudyNest</div>
    <h2 style="font-size:18px;margin:0 0 14px;">${escapeHtml(subject)}</h2>
    <div style="font-size:14px;">${body}</div>
    <div style="margin-top:22px;padding-top:14px;border-top:1px solid rgba(255,255,255,.1);font-size:11px;color:#94a3b8;">
      This is a service email about your StudyNest account. No spam, ever.
    </div>
  </div></body></html>`;
}
function escapeHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
async function safeJson(r) { try { return await r.json(); } catch (e) { return null; } }
