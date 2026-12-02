// GET /api/health — public readiness probe. Reports configuration presence only,
// never the values of any key or secret.

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.end();
    return;
  }
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const E = process.env;
  return res.status(200).json({
    ok: true,
    service: 'StudyNest',
    version: '2026-11-30',
    time: new Date().toISOString(),
    email: !!(E.RESEND_API_KEY || E.BREVO_API_KEY || E.EMAIL_WEBHOOK_URL),
    checkout: !!E.STRIPE_SECRET_KEY,
    push: !!E.VAPID_PUBLIC_KEY,
    supabase: !!E.SUPABASE_URL,
    serviceRole: !!E.SUPABASE_SERVICE_ROLE_KEY
  });
};
