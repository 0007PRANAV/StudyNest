# Turning on email in StudyNest (one-time, ~3 minutes)

Students **always** get an in-app 🔔 notification when a video is approved or declined. Email is an extra channel, so nothing breaks while it is off.

The API is already written, tested, and deployed at `/api/notify`. The only missing piece is a provider key in Vercel.

Providers are tried in this order, and a rejected send falls through to the next configured provider:

1. **Brevo** — `BREVO_API_KEY` + `NOTIFY_FROM`
2. **Resend** — `RESEND_API_KEY` + `NOTIFY_FROM`
3. **Webhook** — `EMAIL_WEBHOOK_URL`

## Option A — Brevo now (recommended: no domain needed)

Use this until a domain is purchased. Brevo lets you verify a normal email address as the sender.

1. Sign up at <https://www.brevo.com> and open **Senders, Domains & Dedicated IPs → Senders**.
2. Add the address you want to send from — for example `pranav.websitedev@gmail.com` — and click the verification link Brevo emails you.
3. Open **SMTP & API → API Keys → Generate a new API key** (transactional email permission). Copy it once.
4. In Vercel → **study-nest → Settings → Environment Variables**, add for **Production**:
   - `BREVO_API_KEY` = the key from step 3
   - `NOTIFY_FROM` = `StudyNest <the-address-you-verified@gmail.com>`
5. Save, then **Redeploy** the latest deployment.
6. Open `https://study-nest-ashen.vercel.app/api/email-status`. It must show:
   - `"provider":"brevo"`
   - `"fromConfigured":true`
   - `"misconfigured":false`
   - `"sandbox":false`

If `misconfigured` is `true`, `NOTIFY_FROM` is still the old `onboarding@resend.dev` address. Change it to the address you verified in Brevo.

> Brevo's free tier is enough for a launch. A verified sender can send to any student; a purchased domain is only needed for a more professional address later.

## Option B — Resend later (best with a domain)

Resend's sandbox sender `onboarding@resend.dev` only delivers to the Resend account owner. Use this option after a domain is purchased.

1. Sign up at <https://resend.com> and verify your account.
2. Create an API key: **API Keys → Create API Key** (sending permission).
3. Add your domain in **Domains → Add Domain**, then add the SPF/DKIM DNS records at your DNS host and wait for **Verified**.
4. In Vercel add:
   - `RESEND_API_KEY` = `re_...`
   - `NOTIFY_FROM` = `StudyNest <updates@yourdomain.com>`
5. Save and redeploy.
6. Confirm `/api/email-status` reports `"provider":"resend"`, `"sandbox":false`, and the correct `senderDomain`.

Brevo stays preferred while `BREVO_API_KEY` exists. Once the domain is ready, remove `BREVO_API_KEY` (or keep it as the fallback and remove `RESEND_API_KEY` if you prefer Resend first).

## Option C — Any webhook (Zapier / Make / n8n / your own server)

Add `EMAIL_WEBHOOK_URL` = an `https://` endpoint that accepts JSON with `to`, `subject`, `text`, `html`. Save and redeploy.

## Confirm it worked

- Open `https://studynest-admin.vercel.app/` → **Settings → Email delivery**. It shows the live provider, a sandbox/needs-sender warning when relevant, and the fallback provider.
- Open `https://study-nest-ashen.vercel.app/api/email-status` — flags only, never secrets.
- **Easiest check:** in the main app, open **Settings → Contact email**, save your real email, then tap **📧 Send me a test email**. It must say **Test email sent ✓** and the message must arrive (check spam the first time).
- Approve a test video from an account with a real contact email. The toast will say **email sent**.

### What the status fields mean

| Field | Meaning |
| --- | --- |
| `provider` | The provider that will be tried first (`brevo`, `resend`, `webhook`). |
| `fallback` | The next configured provider if the first one rejects the send. |
| `fromConfigured` | `NOTIFY_FROM` is set. |
| `senderDomain` | Domain of the configured sender (never the full address). |
| `sandbox` | Resend is selected with `onboarding@resend.dev`; only the account owner receives mail. |
| `misconfigured` | Brevo is selected but `NOTIFY_FROM` is missing or still `resend.dev`. |

## Why an avatar/username login may not get email

Accounts created with a username use a local `@studynest.local` address, which cannot receive mail. Ask those students to open **Settings → Contact email** and save a real email. Google/GitHub sign-ins capture the real email automatically. The admin skips undeliverable `.local` addresses instead of failing the approval.

## Security notes

- `/api/notify` verifies the caller's Supabase access token before sending, so it is not an open relay.
- Keys are never returned by any API and never written into the browser app.
- Rotate a key immediately if it was ever pasted into a chat or screenshot.
- Questions: <mailto:pranav.websitedev@gmail.com>
