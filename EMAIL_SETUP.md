# Turning on email in StudyNest (one-time, ~3 minutes)

Students **always** get an in-app 🔔 notification when a video is approved or declined. Email is an extra channel. Nothing in the app breaks while it is off.

The API is already written, tested, and deployed at `/api/notify`. The only missing piece is a provider key in Vercel.

## Option A — Resend (recommended, free tier)

1. Sign up at <https://resend.com> and verify your account.
2. Create an API key: **API Keys → Create API Key** (sending permission). Copy it.
3. For testing, you can use Resend's sandbox sender `StudyNest <onboarding@resend.dev>` and send only to your own verified email.
4. For real students, verify your own domain in Resend:
   - In Resend, go to **Domains → Add Domain** and enter your sending domain (for example `yourdomain.com`).
   - Add the DNS records Resend provides (SPF/DKIM and any required verification records) at your DNS host.
   - Wait for Resend to show the domain as verified.
   - Change `NOTIFY_FROM` to an address on that verified domain, for example `StudyNest <updates@yourdomain.com>`.
5. In Vercel → **study-nest** → Settings → Environment Variables, add:
   - `RESEND_API_KEY` = `re_...`
   - `NOTIFY_FROM` = `StudyNest <updates@yourdomain.com>` (or your verified sender)
6. Select **Production**, save, then **Redeploy** the latest deployment.
7. Test by signing into the main app, opening **Settings → Contact email**, saving a real email, and tapping **📧 Send me a test email**. Confirm it reports **Test email sent ✓** and arrives in the inbox.

> **Sandbox sender limitation:** `onboarding@resend.dev` only delivers to the verified email address on the Resend account. Any other recipient is rejected (HTTP 403). Verify a domain and update `NOTIFY_FROM` before inviting real students.

## Option B — Brevo (free tier)

1. Sign up at <https://www.brevo.com> and create an SMTP/API key.
2. Verify a sender email in Brevo.
3. Add in Vercel:
   - `BREVO_API_KEY` = the key
   - `NOTIFY_FROM` = `StudyNest <your-verified-sender@example.com>`
4. Save and redeploy.

## Option C — Any webhook (Zapier / Make / n8n / your own server)

Add `EMAIL_WEBHOOK_URL` = an `https://` endpoint that accepts JSON with `to`, `subject`, `text`, `html`. Save and redeploy.

## Confirm it worked

- Open `https://studynest-admin.vercel.app/` → **Settings → Email delivery**. It shows `Live · resend` / `brevo` / `webhook`, or `In-app only`.
- You can also open `https://study-nest-ashen.vercel.app/api/email-status` (returns flags plus `senderDomain` and `sandbox`, never secrets). `"sandbox":true` means mail only reaches the Resend account owner.
- **Easiest check:** in the main app, open Settings → Contact email, save your real email, then tap **📧 Send me a test email** (you must be signed in with Google/GitHub/email). It must say **Test email sent ✓** and the message arrives in your inbox.
- Approve a test video submitted from an account with a real contact email. The toast will say **email sent**.
- **Resend sandbox note:** with `onboarding@resend.dev`, Resend only delivers to the email that owns the Resend account (here: `0007gamerz0007@gmail.com`). Sending to any other address is rejected with HTTP 403. Verify a domain in Resend and change `NOTIFY_FROM` to an address on that domain before inviting real students.

## Why an avatar/username login may not get email

Accounts created with a username use a local `@studynest.local` address, which cannot receive mail. Ask those students to open **Settings → Contact email** and save a real email. Google/GitHub sign-ins capture the real email automatically. The admin skips undeliverable `.local` addresses instead of failing the approval.

## Security notes

- `/api/notify` verifies the caller's Supabase access token before sending, so it is not an open relay.
- Keys are never returned by any API and never written into the browser app.
- Rotate a key immediately if it was ever pasted into a chat or screenshot.
