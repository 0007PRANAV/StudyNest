// Public readiness check for the admin dashboard. Never returns secret values.
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const provider = process.env.RESEND_API_KEY ? 'resend'
    : process.env.BREVO_API_KEY ? 'brevo'
    : (process.env.EMAIL_WEBHOOK_URL && /^https:\/\//.test(process.env.EMAIL_WEBHOOK_URL)) ? 'webhook'
    : null;

  // Report only the sender domain, never the full address or the provider key.
  const from = String(process.env.NOTIFY_FROM || '');
  const match = /<([^>]+)>/.exec(from) || /([^\s<>]+@[^\s<>]+)/.exec(from);
  const sender = match ? match[1].trim().toLowerCase() : '';
  const senderDomain = sender.includes('@') ? sender.split('@').pop() : '';
  // Resend's onboarding@resend.dev sender only delivers to the account owner.
  const sandbox = provider === 'resend' && senderDomain === 'resend.dev';

  let hint = 'Add RESEND_API_KEY (recommended), BREVO_API_KEY, or EMAIL_WEBHOOK_URL in Vercel to enable email.';
  if (provider && sandbox) hint = 'Sandbox sender: Resend only delivers to the account owner. Verify a domain and set NOTIFY_FROM to an address on it before inviting students.';
  else if (provider) hint = 'Email delivery is live.';

  res.status(200).json({
    ok: true,
    enabled: !!provider,
    provider,
    fromConfigured: !!process.env.NOTIFY_FROM,
    senderDomain,
    sandbox,
    hint
  });
};
