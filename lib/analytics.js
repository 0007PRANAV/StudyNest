// Privacy-friendly product analytics. Receives only an anonymous installation id,
// a known event name, a page path and the plan label. No IP, user agent, study
// content, email or message text is stored. Set ANALYTICS_ID in Vercel to enable it.

const EVENTS = new Set([
  'app_open', 'plan_active', 'checkout_start', 'checkout_success', 'password_reset',
  'push_enabled', 'study_review', 'ai_first_answer', 'onboarding_done'
]);
const clean = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, n || 80);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    return res.status(204).end();
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });
  if (!process.env.ANALYTICS_ID) return res.status(200).json({ ok: false, skipped: true });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = null; } }
  if (!body || typeof body !== 'object') return res.status(400).json({ ok: false, error: 'Invalid body' });
  if (clean(body.aid, 80) !== clean(process.env.ANALYTICS_ID, 80)) return res.status(200).json({ ok: false, skipped: true });

  const event = clean(body.event, 60);
  if (!EVENTS.has(event)) return res.status(200).json({ ok: false, skipped: true });
  let page = clean(body.page, 120);
  try { page = new URL(page || '/', 'https://studynest.local').pathname.slice(0, 120); } catch (e) { page = '/'; }
  const plan = ['free', 'pro', 'circle'].includes(clean(body.plan, 20)) ? clean(body.plan, 20) : '';

  // Vercel keeps function logs; this line is the only record and contains no PII.
  console.log(JSON.stringify({ at: new Date().toISOString(), event, page, plan }));
  return res.status(204).end();
};
