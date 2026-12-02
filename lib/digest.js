// Weekly progress digest. Two modes:
//   POST /api/digest  (signed-in user) -> email a sample digest to that user
//   GET  /api/digest  (Vercel Cron)    -> email everyone with digest_settings.enabled
// Configure CRON_SECRET for the cron call, plus one email provider (see /api/notify).
// No email is sent when no provider is configured; the app keeps working.

const DEFAULT_URL = 'https://peukoavgmxgjfspqzecw.supabase.co';
const DEFAULT_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBldWtvYXZnbXhnamZzcHF6ZWN3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI4MzgyNTYsImV4cCI6MjA5ODQxNDI1Nn0.RH3tRS7LNJi6nuig7ToJyTWu1wXlxSx8MG3zTHgmmIY';

const base = E => String(E.SUPABASE_URL || E.NEXT_PUBLIC_SUPABASE_URL || DEFAULT_URL).trim().replace(/\/+$/, '');
const anon = E => String(E.SUPABASE_ANON_KEY || E.SUPABASE_PUBLISHABLE_KEY || E.NEXT_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_ANON).trim();
const service = E => String(E.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const clean = (v, n) => String(v == null ? '' : v).slice(0, n || 200).replace(/[\r\n]+/g, ' ').trim();
// Username accounts use <name>@studynest.local, which cannot receive mail.
const isDeliverable = email => {
  const value = String(email || '').trim().toLowerCase();
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) && !/\.local$/.test(value);
};

async function supa(E, path, token, init) {
  const key = token || service(E) || anon(E);
  const headers = Object.assign({ apikey: service(E) || anon(E), Authorization: 'Bearer ' + key, Accept: 'application/json' }, (init && init.headers) || {});
  const r = await fetch(base(E) + path, Object.assign({}, init || {}, { headers }));
  const raw = await r.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch (e) {}
  return { ok: r.ok, status: r.status, data, error: data && (data.message || data.error || data.hint) };
}

async function verifyUser(E, req) {
  const h = req.headers || {}, auth = String(h.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  try {
    const r = await supa(E, '/auth/v1/user', token);
    return r.ok && r.data && r.data.id ? { uid: r.data.id, email: r.data.email || '', token } : null;
  } catch (e) { return null; }
}

function asObj(v) {
  if (!v) return {};
  if (typeof v === 'string') { try { return JSON.parse(v) || {}; } catch (e) { return {}; } }
  return typeof v === 'object' ? v : {};
}

async function digestData(E, uid, token) {
  const profile = await supa(E, '/rest/v1/profiles?select=username,name&id=eq.' + encodeURIComponent(uid) + '&limit=1', token);
  const p = (profile.data && profile.data[0]) || {};
  const username = clean(p.username || '', 40);
  const data = await supa(E, '/rest/v1/user_data?select=key,value&user_id=eq.' + encodeURIComponent(uid), token);
  const kv = {};
  (Array.isArray(data.data) ? data.data : []).forEach(r => { if (r && r.key) kv[r.key] = r.value; });
  const daily = asObj(kv['sn_daily_' + username]);
  const dates = [];
  for (let i = 0; i < 7; i++) { const d = new Date(Date.now() - i * 86400000); dates.push(d.toISOString().slice(0, 10)); }
  const sum = kind => dates.reduce((n, day) => n + (Number((asObj(daily[day]))[kind]) || 0), 0);
  const cards = Array.isArray(kv['sn_cards_' + username]) ? kv['sn_cards_' + username] : [];
  const notes = Array.isArray(kv['sn_notes_' + username]) ? kv['sn_notes_' + username] : [];
  const focus = asObj(kv['sn_focus_' + username]);
  const goals = asObj(kv['sn_goals_' + username]);
  return {
    name: clean(p.name || 'student', 80), username,
    focusDays: Object.keys(asObj(focus.days)).filter(day => dates.includes(day)).length,
    cards: sum('cards'), homework: sum('homework'), notes: sum('notes'),
    mastered: cards.filter(c => c && (Number(c.reps) || 0) >= 3 && (Number(c.interval) || 0) >= 8).length,
    due: cards.filter(c => c && Number(c.due || 0) <= Date.now()).length,
    noteFiles: notes.reduce((n, f) => n + ((f && Array.isArray(f.images)) ? f.images.length : 0), 0),
    focusGoal: Number(goals.focus) || 0
  };
}

function digestText(d) {
  return [
    'Hi ' + d.name + ',',
    '',
    'Here is your StudyNest week:',
    '• ' + d.focusDays + ' focus day' + (d.focusDays === 1 ? '' : 's') + (d.focusGoal ? ' (your goal: ' + d.focusGoal + ' minutes/day)' : ''),
    '• ' + d.cards + ' flashcard reviews · ' + d.mastered + ' cards mastered · ' + d.due + ' due now',
    '• ' + d.homework + ' homework items and ' + d.notes + ' study notes',
    '• ' + d.noteFiles + ' files saved in your notebook',
    '',
    'Open StudyNest to keep your streak going. Core tools stay free, and there are no ads.',
    '',
    'You can turn this digest off any time in Settings → Alerts & digests.'
  ].join('\n');
}

async function sendEmail(E, to, subject, text) {
  const from = E.NOTIFY_FROM || 'StudyNest <onboarding@resend.dev>';
  const html = '<div style="font-family:Segoe UI,system-ui,sans-serif;font-size:14px;line-height:1.6;">' +
    text.split('\n').map(l => '<div>' + clean(l, 500).replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</div>').join('') + '</div>';
  const failures = [];

  // Brevo first: a verified sender works before a domain exists. A rejected
  // send falls through to Resend, then a webhook, so a digest is not lost.
  if (E.BREVO_API_KEY) {
    try {
      const m = /<([^>]+)>/.exec(from), senderEmail = (m ? m[1] : from).trim();
      const senderName = m ? from.replace(/<[^>]+>/, '').trim().replace(/^"|"$/g, '') || 'StudyNest' : 'StudyNest';
      const r = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', headers: { 'api-key': E.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ sender: { name: senderName, email: senderEmail }, to: [{ email: to }], subject, textContent: text, htmlContent: html })
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, provider: 'brevo', id: j && j.messageId };
      failures.push({ provider: 'brevo', error: clean((j && (j.message || j.code)) || ('HTTP ' + r.status), 200) });
    } catch (e) {
      failures.push({ provider: 'brevo', error: clean(e && e.message || 'Brevo request failed', 200) });
    }
  }

  if (E.RESEND_API_KEY) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', headers: { Authorization: 'Bearer ' + E.RESEND_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, text, html })
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return { ok: true, provider: 'resend', id: j && j.id };
      failures.push({ provider: 'resend', error: clean((j && (j.message || j.error)) || ('HTTP ' + r.status), 200) });
    } catch (e) {
      failures.push({ provider: 'resend', error: clean(e && e.message || 'Resend request failed', 200) });
    }
  }

  if (E.EMAIL_WEBHOOK_URL && /^https:\/\//.test(E.EMAIL_WEBHOOK_URL)) {
    try {
      const r = await fetch(E.EMAIL_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, subject, text, html }) });
      if (r.ok) return { ok: true, provider: 'webhook' };
      failures.push({ provider: 'webhook', error: 'Webhook HTTP ' + r.status });
    } catch (e) {
      failures.push({ provider: 'webhook', error: clean(e && e.message || 'Webhook request failed', 200) });
    }
  }

  if (failures.length) return { ok: false, provider: failures[0].provider, error: failures[0].error, attempts: failures };
  return { ok: false, skipped: true, reason: 'No email provider configured' };
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const E = process.env, h = req.headers || {};
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-cron-secret');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    return res.status(204).end();
  }

  try {
    if (req.method === 'POST') {
      const who = await verifyUser(E, req);
      if (!who) return res.status(401).json({ ok: false, error: 'Sign in required' });
      if (!isDeliverable(who.email)) return res.status(400).json({ ok: false, error: 'Add a real email in Settings first' });
      const d = await digestData(E, who.uid, who.token);
      const sent = await sendEmail(E, who.email, 'Your StudyNest weekly digest', digestText(d));
      return res.status(200).json(Object.assign({ ok: !!sent.ok, to: who.email.replace(/^(.{2}).+(@.*)$/, '$1***$2') }, sent));
    }

    if (req.method === 'GET') {
      const secret = String(E.CRON_SECRET || ''), auth = String(h.authorization || '');
      const provided = String(h['x-cron-secret'] || (auth.startsWith('Bearer ') ? auth.slice(7) : ''));
      if (!secret || !provided || provided !== secret) return res.status(401).json({ ok: false, error: 'Cron secret required' });
      if (!service(E)) return res.status(503).json({ ok: false, error: 'Service role key not configured' });
      // Hobby plans allow only daily cron schedules. The handler filters by the
      // user's saved weekday so everyone still receives one digest per week.
      // ?force=1 is a manual/test override for someone who already knows CRON_SECRET.
      const forced = String((req.query && req.query.force) || '') === '1';
      const day = new Date().getUTCDay();
      const dayFilter = forced ? '' : '&day_of_week=eq.' + day;
      const settings = await supa(E, '/rest/v1/digest_settings?select=user_id,day_of_week&enabled=eq.true' + dayFilter, null);
      if (!settings.ok) return res.status(502).json({ ok: false, error: 'Could not read digest settings' });
      let sent = 0, skipped = 0, failed = 0;
      for (const s of (settings.data || [])) {
        try {
          const user = await supa(E, '/auth/v1/admin/users/' + encodeURIComponent(s.user_id), null);
          const email = user.data && user.data.email;
          if (!isDeliverable(email)) { skipped++; continue; }
          const d = await digestData(E, s.user_id, null);
          const out = await sendEmail(E, email, 'Your StudyNest weekly digest', digestText(d));
          if (out.ok) sent++; else if (out.skipped) { skipped++; break; } else failed++;
        } catch (e) { failed++; }
      }
      return res.status(200).json({ ok: true, sent, skipped, failed });
    }

    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'Digest failed' });
  }
};
