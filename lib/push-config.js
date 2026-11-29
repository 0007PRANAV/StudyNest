// GET /api/push-config — public browser config for Web Push.
// Only the VAPID PUBLIC key is returned; the private key is never exposed.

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

  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  return res.status(200).json({ ok: true, enabled: !!publicKey, vapidPublicKey: publicKey || null });
};
