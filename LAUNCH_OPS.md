# StudyNest launch operations — status and remaining steps

Last verified: 2026-12-02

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

The unused duplicate `SUPABASE_SERVICE_ROLE_KEY_` (trailing underscore) has been
removed from Vercel; the app reads the exact name without it.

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

### 3. Payments — DEFERRED (UPI / GPay after development)

Decision: finish the app and buy the domain first. Payments will be set up through
GPay/UPI afterwards, not now.

- The current code implements Stripe Checkout plus the billing portal, with a safe
  fallback: when payment keys are absent, pricing shows the founding-member email
  path and nothing breaks. `/api/health` correctly reports `"checkout":false`.
- GPay on the web is not a standalone integration. It usually needs **Razorpay** or
  **Stripe UPI** (Stripe supports UPI in India). Choose one when payments start,
  then add its keys, checkout call, webhook and entitlement write.
- Do **not** enable Stripe card checkout just to make the status page green. A
  half-configured payment page is worse than a clearly deferred one.

Reference if Stripe is chosen later:

| Variable | Where |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe → Developers → API keys |
| `STRIPE_PRO_PRICE_ID` | Stripe → Products → Pro price |
| `STRIPE_CIRCLE_PRICE_ID` | Stripe → Products → Circle price |
| `STRIPE_WEBHOOK_SECRET` | Stripe → Developers → Webhooks → endpoint secret |

Webhook endpoint: `https://study-nest-ashen.vercel.app/api/stripe`
Events: `checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`.

Verify when enabled: `/api/health` shows `"checkout":true`; a test-mode Checkout
completes and the `entitlements` row appears in Supabase.

### 4. Email — Brevo now, domain later

The code now tries **Brevo first**, then Resend, then a webhook. A rejected send
falls through to the next configured provider. Brevo needs only a verified sender
email, so it works before a domain exists.

1. Brevo → **Senders, Domains & Dedicated IPs → Senders** → add and verify the
   sending address (for example `pranav.websitedev@gmail.com`).
2. Brevo → **SMTP & API → API Keys** → create a transactional key.
3. Vercel → add for Production:
   - `BREVO_API_KEY` = the key
   - `NOTIFY_FROM` = `StudyNest <the-address-verified-in-Brevo>`
4. Redeploy. `RESEND_API_KEY` can stay as a fallback.

Verify: `/api/email-status` must report `"provider":"brevo"`, `"sandbox":false`,
`"misconfigured":false`; then send a test email from Settings → Contact email.

**Domain later:** when the app is finished, buy a domain and verify it in Resend.
Set `NOTIFY_FROM` to an address on that domain and either remove `BREVO_API_KEY`
or remove `RESEND_API_KEY` to choose which provider is preferred.

### 5. Security: rotate exposed secrets

Any key that ever appeared in chat, a log, or a screenshot is compromised.

- [ ] Vercel access token → **Account Settings → Tokens → revoke**, create a new one.
- [ ] Resend API key → **API Keys → revoke**, create a new one, update Vercel.
      Do this again after Brevo is live if the old Resend key was ever exposed.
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
# expect email:true, push:true, supabase:true, serviceRole:true;
# checkout stays false until UPI/GPay (or Stripe) is enabled

curl -s https://study-nest-ashen.vercel.app/api/email-status
# expect provider:brevo, fallback:resend, sandbox:false, misconfigured:false
# flags only, never secrets

node tests/launch.test.js && node tests/launch_features.test.js

# every public page and readiness API against the live deployment
node scripts/live-smoke.mjs
node scripts/live-smoke.mjs https://your-preview-url.vercel.app
```

Launch is complete when `/api/health` reports `email`, `push`, `supabase` and
`serviceRole` as configured. `checkout` is intentionally deferred until the
UPI/GPay decision, so it is not a launch blocker.
