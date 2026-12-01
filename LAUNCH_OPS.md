# StudyNest launch operations — status and remaining steps

Last verified: 2026-12-01 · code at `ef8ed65`

The app is deployed and works in degraded mode when optional keys are absent.
This file tracks the **dashboard-only** work that cannot be done from code.

Live targets:

- App: <https://study-nest-ashen.vercel.app/>
- Admin: <https://studynest-admin.vercel.app/>
- Supabase project: `peukoavgmxgjfspqzecw`
- Vercel project: `0007pranavs-projects/study-nest`

## Done

- [x] All 18 launch features implemented, tested and deployed.
- [x] Supabase migration `20261130_launch_features.sql` applied (11 tables verified).
- [x] Password reset redirect URL added (`https://study-nest-ashen.vercel.app/?reset=1`).
- [x] Unverified test account deleted; user list clean.
- [x] `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET` added to Vercel.
- [x] Weekly digest cron defined in `vercel.json` (`GET /api/digest`, `0 7 * * *` UTC).
- [x] Stripe webhook verifies exact raw request bytes.
- [x] All 9 test suites pass.

## Remaining (needs a signed-in dashboard)

Work top to bottom. Each item lists the click path and how to verify.

### 1. Server-side AI quotas and digest writes — `SUPABASE_SERVICE_ROLE_KEY`

Without it the AI falls back to a per-connection guard and the digest cannot read
`digest_settings` server-side.

1. Supabase → project → **Settings → API → Project API keys**.
2. Copy the **`service_role`** secret (reveal required).
3. Vercel → **study-nest → Settings → Environment Variables** → add
   `SUPABASE_SERVICE_ROLE_KEY` for **Production**, save.
4. **Redeploy** the latest deployment.

Verify: `curl -s https://study-nest-ashen.vercel.app/api/health` — `supabase` stays
`true`; then run the digest check below.

Never paste this key into chat, code, or a commit.

### 2. Confirm the weekly digest is scheduled

1. Vercel → **study-nest → Schedules** (or **Settings → Cron Jobs**).
2. Confirm a job for `/api/digest` at `0 7 * * *`.
3. Trigger once manually, or wait for the next 07:00 UTC run.

Verify:

```bash
# unauthenticated: must be 401
curl -s -o /dev/null -w "%{http_code}\n" https://study-nest-ashen.vercel.app/api/digest
# with the secret: 200 + per-user filtering by saved weekday
curl -s -H "Authorization: Bearer $CRON_SECRET" https://study-nest-ashen.vercel.app/api/digest
```

### 3. Payments (Stripe)

Create the products/prices, then set:

| Variable | Where |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys |
| `STRIPE_PRO_PRICE_ID` | Stripe → Products → Pro price |
| `STRIPE_CIRCLE_PRICE_ID` | Stripe → Products → Circle price |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Developers → Webhooks → endpoint secret |

Webhook endpoint: `https://study-nest-ashen.vercel.app/api/stripe`
Events: `checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`.

Verify: `/api/health` shows `"checkout":true`; a test-mode Checkout completes and
the `entitlements` row appears in Supabase.

### 4. Email to real students (Resend domain)

Sandbox sender `onboarding@resend.dev` only delivers to the Resend account owner.

1. Resend → **Domains → Add Domain** (e.g. your own domain).
2. Add the SPF/DKIM DNS records at your DNS host; wait for **Verified**.
3. Vercel → add/update `NOTIFY_FROM` = `StudyNest <updates@yourdomain.com>`, redeploy.
4. App → Settings → Contact email → **📧 Send me a test email**.

Verify: `/api/email-status` reports the live provider; the test email arrives.

### 5. Security: rotate exposed secrets

Any key that ever appeared in chat, a log, or a screenshot is compromised.

- [ ] Vercel access token → **Account Settings → Tokens → revoke**, create a new one.
- [ ] Resend API key → **API Keys → revoke**, create a new one, update Vercel.
- [ ] GitHub personal access tokens → **Settings → Developer settings → Tokens**,
      revoke older PATs and keep only what CI needs.
- [ ] Stripe keys if they were ever shared in plain text → roll in Stripe.

Rotate **after** the replacement value is already live in Vercel, then redeploy.

### 6. Optional monitoring

- [ ] `SENTRY_DSN` in Vercel for error envelopes (no study content is sent).
- [ ] `ANALYTICS_ID` for privacy-friendly event counts via `/api/analytics`.

## Verification checklist

```bash
curl -s https://study-nest-ashen.vercel.app/api/health
# expect email:true, supabase:true; checkout/push true once configured

curl -s https://study-nest-ashen.vercel.app/api/email-status
# provider flags only, never secrets

node tests/launch.test.js && node tests/launch_features.test.js
```

Launch is complete when every "Remaining" box is ticked and `/api/health` reports
`email`, `checkout`, `push` and `supabase` as configured.
