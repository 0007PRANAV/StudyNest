# StudyNest

A mobile-first study companion with notes, question papers, timetables, homework, a study room, friends, chat, announcements, an AI tutor, a library, moderated videos, daily streaks, and 119 achievements.

## New: Today, goals, progress & search

- **🏠 Today** — the new home screen: greeting, streak and level, three daily goal rings, exam countdown, homework due, personalised study plan, quick actions and a Continue Reading shelf.
- **📊 Progress** — level/XP bar, six lifetime stats, a 7-day focus chart, a 28-day consistency heatmap, editable daily targets (focus, tasks, cards, books, videos) and the badges you are closest to earning.
- **🔍 Search everything** — tap 🔍 in the top bar or press **Ctrl / ⌘ + K** to find pages, notes, folders, homework, 103 books and videos instantly.
- **☀️ Light / dark theme** — switch from the top bar; the choice is saved to your account and follows you to every device.
- **📚 Library extras** — All / ★ Saved / 📖 Reading views, A–Z or recent sorting, a Continue Reading shelf and a ✅ finished marker. 103 books, 70 one-click PDFs.
- **🎬 Video extras** — four curated learning paths with step-by-step progress, ★ Watch later, and search. Submissions still require admin approval.
- **favicon.svg** — a real vector icon, and `/favicon.ico` now serves the app icon instead of the HTML shell.

## Launch-ready trust layer

- Public pages: `/pricing` (plans + FAQ), `/terms`, `/privacy`, `/refund`, plus `/pdfs` (103 books / 70 direct PDFs). All linked from the sign-in screen and Settings.
- SEO/social metadata, `sitemap.xml`, `robots.txt`, and a real favicon so the app is discoverable and shareable.
- Settings → **Contact email** lets students receive real email about video reviews; Google/GitHub accounts capture it automatically.
- In-app feedback modal, offline banner, and a friendly global error message instead of a blank screen.
- Email on approve/decline is fully implemented: Brevo first, then Resend, then a webhook (a rejected send falls through to the next provider). See [EMAIL_SETUP.md](EMAIL_SETUP.md) for the one-time Vercel setup. Admin → Settings shows live email status, fallback provider and sandbox/misconfiguration warnings.

## Launch operations

See [LAUNCH_OPS.md](LAUNCH_OPS.md) for the live status of the remaining dashboard-only steps (Brevo key, service-role key, digest cron, secret rotation) with click paths and verification commands. A domain and UPI/GPay payments are intentionally deferred until the app is finished.

All launch integrations are **optional**. StudyNest should continue to work in degraded mode when keys are absent; do not claim payments or delivery channels are active unless configuration is present.

### Required deployment step

- Run the Supabase migration in **Supabase → SQL Editor**: `supabase/migrations/20261130_launch_features.sql`. It is idempotent and adds 11 tables including entitlements, push subscriptions, syllabus, digest settings, audit log and quota usage.
- In Supabase → Authentication → URL Configuration, add `https://study-nest-ashen.vercel.app/?reset=1` to **Redirect URLs** so password reset links return to the app.

### Environment variables

Set only the variables for the services you want to activate:

| Feature | Variables | Notes |
| --- | --- | --- |
| Payments (deferred) | Stripe: `STRIPE_SECRET_KEY`, `STRIPE_PRO_PRICE_ID`, `STRIPE_CIRCLE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | Payments are deferred until after launch and will use UPI/GPay (via Razorpay or Stripe UPI). The current code supports Stripe Checkout at `/api/checkout`, `/api/portal`, `/api/stripe`; when unset, pricing directs users to founding-member email access. No card data touches StudyNest. |
| Server-side AI quotas | `SUPABASE_SERVICE_ROLE_KEY` | Required for per-account daily AI limits and usage rows. Without it the AI falls back to the existing per-connection guard. |
| Web Push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Enables push subscription/delivery. |
| Error monitoring | `SENTRY_DSN` | Optional error envelope reporting; no study content is sent. |
| Analytics | `ANALYTICS_ID` | Optional privacy-friendly event counts via `/api/analytics` (event name, page path, plan only). |
| Email | `BREVO_API_KEY` + `NOTIFY_FROM` (preferred, no domain), or `RESEND_API_KEY` + `NOTIFY_FROM`, or `EMAIL_WEBHOOK_URL` | See [EMAIL_SETUP.md](EMAIL_SETUP.md). Providers are tried Brevo → Resend → webhook. |
| Weekly digest | `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` + an email provider | `vercel.json` defines `GET /api/digest` at `0 7 * * *` UTC; Vercel sends `CRON_SECRET` as the Bearer token. The handler emails only users whose saved weekday matches that day, so each user still gets one digest per week. Users opt in from Settings. |

### Admin and verification

- Canonical admin URL: `https://studynest-admin.vercel.app/`. The main-site `/admin` route redirects there.
- Verify public configuration with `GET /api/health` (booleans/status only, including `serviceRole` for server-side quotas/digest) and `GET /api/email-status`. `node scripts/live-smoke.mjs` checks every public page and readiness API against the live deployment.
- The launch APIs share one Vercel Function (`api/gateway.js`) because Hobby projects allow only 12 Functions per deployment. Public URLs stay unchanged via rewrites; handler logic lives in `lib/`.
- The gateway disables Vercel body parsing and reads the request stream itself. `/api/stripe` receives the untouched raw bytes so Stripe signature verification is exact; all other routes still get parsed JSON.
- Before inviting real users, confirm the Brevo sender verification and `NOTIFY_FROM`, VAPID keys, and the service-role key. Resend domain verification, Stripe/UPI keys, and Sentry DSN are optional follow-ups.

### Security and data notes

- **Never commit secrets.** If any secret was exposed in chat, logs, screenshots, or tickets, rotate it immediately before going live.
- Local/offline cache keys are device-local and are **never synced** as account data.

## Library, videos, streaks & achievements

- **📚 Library** — a built-in shelf of 90+ free/open books and courses (Gutenberg, OpenStax, MIT OCW, Khan Academy, NCERT and more) across 13 categories, with search, save and read tracking. Admins can add or remove shared books.
- **🎬 Videos** — only approved, genuinely educational videos are visible. Students can submit a link or upload a video file (max 100 MB). Submissions show **⏳ Waiting for Admin’s Approval** until an admin approves or declines them. Students get an in-app notification (and an email when a provider key is configured) on review.
- **🔥 Streaks** — a daily check-in streak with best/total counts, a 7-day strip, and a once-a-day surprise reward.
- **🏆 119 badges & levels** — badges across AI use, streaks, notes, homework, flashcards, quizzes, friends, library, videos, focus time, profile setup and special one-off actions. XP and levels are calculated automatically. Badges unlock with a toast and are saved to your account.
- **🪑 Study Room** — the old Seats page is now a daily-use room with three tabs: claim a seat, run a focus timer (15/25/50 min with a weekly chart), and see who else is in the room.
- **🔔 Notifications** — a bell in the top bar with an inbox for badge unlocks, surprises and video decisions.

## AI tutor

- Sees your notes, question papers, timetable, homework, seating and announcements, and can change them (with an Undo button).
- Attach images, PDFs and text files, or attach a whole notes folder; mention a folder name and it is attached automatically.
- Generates images (free Pollinations service) and short captioned explainer videos recorded in the browser.
- Chat history is saved per user on the device; answers render as formatted markdown with a "Thought for Ns" step breakdown.

## Storage

Uploaded photos, videos, PDFs, ZIPs and other files are stored as Blobs in IndexedDB on the user's device. Only small metadata (names, labels, timestamps) is kept in localStorage. Images are compressed to JPEG at quality 0.7 and 1100 px before saving. This avoids the ~5 MB localStorage limit that previously caused uploads to disappear.

## Accounts and cloud sync

Signing in uses Supabase Auth. Each account's per-user keys (`notes_*`, `qp_*`, `hw_*`, `aichats_*`, `plan_*`, `profile_*`, etc.) are mirrored to the `public.user_data` table, so the same account shows the same notes, homework and AI history in every tab and on every device. localStorage remains an offline cache.

- The app polls the cloud every 25 seconds while the tab is visible, and pushes local edits after a short debounce.
- Role and suspension flags always come from `public.profiles`, never from the cache.
- Passwords and session tokens are never synced.
- "Download my data" produces a complete JSON backup plus a readable PDF summary.

### Login notes

- You can sign in with a username (`pranav`) or the full email used at signup (`name@gmail.com`).
- If a username is shared by two accounts, use the full email so the app signs you into the right one.
- The canonical admin dashboard is `https://studynest-admin.vercel.app/`. `/admin` on the main site redirects there.

## Database setup for the new sections

Run **one file** in Supabase → SQL Editor → New query → paste → Run:

```
StudyNest/supabase/migrations/20261111_library_videos_badges.sql
```

Or use the combined file in the admin repo: `StudyNest-Admin/RUN_ALL_FIXES.sql` (includes the admin fixes and the new tables). It is safe to run more than once.

It creates `library_books`, `library_progress`, `video_submissions`, `user_streaks`, `user_badges`, `notifications`, `focus_sessions`, and the public `videos` storage bucket, with RLS policies. Until it is run, the app still works: library and video data fall back to the device, and badge/streak data stays local.

### Email notifications (optional)

Video approval/decline emails use `/api/notify`, which tries Brevo, then Resend, then a webhook. Set in Vercel:

- `BREVO_API_KEY` + `NOTIFY_FROM` (preferred: verify a sender, no domain needed), or
- `RESEND_API_KEY` + `NOTIFY_FROM` (after a domain is verified)

Without a key, students still receive an in-app notification in the 🔔 inbox.

## AI setup (required)

The browser never holds an API key. AI requests go to `/api/ai`, which is implemented for both hosting setups:

- Vercel: `api/ai.js` (this is what `study-nest-ashen.vercel.app` uses)
- Cloudflare Workers: `worker.js`

### Vercel

1. Open the project in Vercel → **Settings** → **Environment Variables**.
2. Add either key for Production, Preview, and Development:
   - `GEMINI_API_KEY` — free tier available from [Google AI Studio](https://aistudio.google.com/apikey)
   - `ANTHROPIC_API_KEY` — paid Anthropic key
3. Redeploy the project.
4. Optional overrides: `GEMINI_MODEL`, `ANTHROPIC_MODEL`, or `AI_PROVIDER` (`gemini` / `anthropic`). Providers are tried in order and fall back automatically if one fails.
5. Check the setup by opening `/api/ai` in a browser: it shows which keys the server can see (never the key values).

Note: keys must be set in Vercel (or as Cloudflare Worker secrets). GitHub repository/environment secrets are not visible to the running site.

Without either key, text AI falls back to the free, rate-limited Pollinations API so the AI tutor still works. Image-based AI tools require `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`.

### Cloudflare Workers

1. Deploy with Wrangler (the `assets` binding is already configured in `wrangler.jsonc`).
2. Add your Anthropic API key as a secret:

```bash
npx wrangler secret put ANTHROPIC_API_KEY
```

3. Optional: override the model (default `claude-sonnet-5-5`):

```bash
npx wrangler secret put AI_MODEL
```

Run locally with:

```bash
npx wrangler dev
```

For local AI testing, create a `.dev.vars` file (already git-ignored):

```bash
ANTHROPIC_API_KEY=your-key-here
```
