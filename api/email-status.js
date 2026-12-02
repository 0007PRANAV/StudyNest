// Public readiness check for the admin dashboard. Never returns secret values.
module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const brevoKey = process.env.BREVO_API_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const hook = process.env.EMAIL_WEBHOOK_URL && /^https:\/\//.test(process.env.EMAIL_WEBHOOK_URL);
  const provider = brevoKey ? 'brevo' : resendKey ? 'resend' : hook ? 'webhook' : null;
  const fallback = (brevoKey && resendKey) ? 'resend'
    : (brevoKey && hook) ? 'webhook'
    : (resendKey && hook) ? 'webhook'
    : null;

  // Report only the sender domain, never the full address or the provider key.
  const from = String(process.env.NOTIFY_FROM || '');
  const match = /<([^>]+)>/.exec(from) || /([^\s<>]+@[^\s<>]+)/.exec(from);
  const sender = match ? match[1].trim().toLowerCase() : '';
  const senderDomain = sender.includes('@') ? sender.split('@').pop() : '';
  // Resend's onboarding@resend.dev sender only delivers to the account owner.
  const sandbox = provider === 'resend' && senderDomain === 'resend.dev';
  // Brevo only accepts senders verified on the Brevo account; resend.dev is not one.
  const misconfigured = provider === 'brevo' && (!sender || senderDomain === 'resend.dev');

  let hint = 'Add BREVO_API_KEY (no domain needed), RESEND_API_KEY, or EMAIL_WEBHOOK_URL in Vercel to enable email.';
  if (misconfigured) hint = 'Brevo is selected but NOTIFY_FROM is still the Resend sandbox sender. Set NOTIFY_FROM to the address you verified in Brevo, then redeploy.';
  else if (provider && sandbox) hint = 'Sandbox sender: Resend only delivers to the account owner. Verify a domain and set NOTIFY_FROM to an address on it before inviting students.';
  else if (provider) hint = 'Email delivery is live.';

  res.status(200).json({
    ok: true,
    enabled: !!provider,
    provider,
    fallback,
    fromConfigured: !!process.env.NOTIFY_FROM,
    senderDomain,
    sandbox,
    misconfigured,
    hint
  });
};
