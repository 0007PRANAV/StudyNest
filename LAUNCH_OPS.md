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
- [x] `SUPABASE_SERVICE_ROLE_KEY` present in Vercel Production (secret, production target; system env exposure enabled).
- [x] Cron `/api/digest` confirmed bound to the redeployed production build.
- [x] `/api/health` now reports a presence-only `serviceRole` flag and `/status` shows it.

## Remaining (needs a signed-in dashboard)

Work top to bottom. Each item lists the click path and how to verify.

### 1. Server-side AI quotas and digest writes — `SUPABASE_SERVICE_ROLE_KEY` — DONE

Verified in the Vercel project config: `SUPABASE_SERVICE_ROLE_KEY` is a sensitive
variable targeted at Production, and system environment variables are exposed to
functions. Without it the AI falls back to a per-connection guard and the digest
cannot read `digest_settings` server-side.

Verify after any future change: `curl -s https://study-nest-ashen.vercel.app/api/health`
must report `"serviceRole":true`. Never paste this key into chat, code, or a commit.

Note: `SUPABASE_SERVICE_ROLE_KEY_` (trailing underscore) is an unused duplicate —
the app reads the exact name without it.

### 2. Confirm the weekly digest is scheduled — DONE

The Vercel project API reports the cron `definitions: [{path:"/api/digest",
schedule:"0 7 * * *"}]`, with `disabledAt:null` and `deploymentId` pointing at the
latest production build. The Schedules UI renders blank, so use the project API or
wait for the next 07:00 UTC run; no manual action is needed.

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
- [x] GitHub personal access tokens — four expired PATs revoked (InterviewEdge,
      OPENCODE, CLAUDE2, Claude). Kept `OPENCODE9` (active) plus `Cluade4` and
      `CLAUDE3`, which are unused and expire 2026-12-12; revoke those too if unused.
- [ ] Stripe keys if they were ever shared in plain text → roll in Stripe.
- [x] Unused duplicate `SUPABASE_SERVICE_ROLE_KEY_` removed from Vercel.

Rotate **after** the replacement value is already live in Vercel, then redeploy.

### 6. Optional monitoring

- [ ] `SENTRY_DSN` in Vercel for error envelopes (no study content is sent).
- [ ] `ANALYTICS_ID` for privacy-friendly event counts via `/api/analytics`.

## Verification checklist

```bash
curl -s https://study-nest-ashen.vercel.app/api/health
# expect email:true, supabase:true, serviceRole:true;
# checkout/push true once Stripe/VAPID are configured

curl -s https://study-nest-ashen.vercel.app/api/email-status
# provider flags only, never secrets

node tests/launch.test.js && node tests/launch_features.test.js

# every public page and readiness API against the live deployment
node scripts/live-smoke.mjs
node scripts/live-smoke.mjs https://your-preview-url.vercel.app
```

Launch is complete when every "Remaining" box is ticked and `/api/health` reports
`email`, `checkout`, `push` and `supabase` as configured.
