// Public readiness check for the admin dashboard. Never returns secret values.
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const provider = process.env.RESEND_API_KEY ? 'resend'
    : process.env.BREVO_API_KEY ? 'brevo'
    : (process.env.EMAIL_WEBHOOK_URL && /^https:\/\//.test(process.env.EMAIL_WEBHOOK_URL)) ? 'webhook'
    : null;
  res.status(200).json({
    ok: true,
    enabled: !!provider,
    provider,
    fromConfigured: !!process.env.NOTIFY_FROM,
    hint: provider ? 'Email delivery is live.' : 'Add RESEND_API_KEY (recommended), BREVO_API_KEY, or EMAIL_WEBHOOK_URL in Vercel to enable email.'
  });
};
