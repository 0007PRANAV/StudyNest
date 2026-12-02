// Launch-feature tests: payments, recovery, consent, digest, push, quotas,
// monitoring, service worker and database migration. No network or real keys.
// Run: node tests/launch_features.test.js
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const realFetch = global.fetch;
let lastFetch = null;

const ENV_KEYS = [
  'STRIPE_SECRET_KEY', 'STRIPE_PRO_PRICE_ID', 'STRIPE_CIRCLE_PRICE_ID', 'STRIPE_WEBHOOK_SECRET',
  'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY',
  'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'CRON_SECRET',
  'ANALYTICS_ID', 'RESEND_API_KEY', 'BREVO_API_KEY', 'EMAIL_WEBHOOK_URL', 'NOTIFY_FROM',
  'APP_URL', 'SENTRY_DSN'
];

function response() {
  const r = { headers: {}, statusCode: 200, body: null, ended: false };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = c => { r.statusCode = c; return r; };
  r.json = v => { r.body = v; return r; };
  r.end = () => { r.ended = true; return r; };
  return r;
}
function R(status, body) {
  return {
    ok: status < 400, status,
    headers: { get: () => 'application/json' },
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
  };
}
function setFetch(impl) {
  global.fetch = async (url, opt) => {
    lastFetch = { url: String(url), opt: opt || {} };
    return impl(lastFetch.url, lastFetch.opt);
  };
}
async function withEnv(values, fn) {
  const saved = {};
  ENV_KEYS.forEach(k => { saved[k] = process.env[k]; delete process.env[k]; });
  Object.assign(process.env, values || {});
  try { return await fn(); }
  finally {
    ENV_KEYS.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });
  }
}
function authFetch(url) {
  return /\/auth\/v1\/user/.test(url) ? R(200, { id: 'u-1', email: 'student@example.com' }) : R(200, []);
}

(async () => {
  try {
    // ---- Static wiring: migration, app hooks, service worker ----
    const migration = read('supabase/migrations/20261130_launch_features.sql');
    const tables = ['entitlements', 'terms_acceptance', 'push_subscriptions', 'syllabus', 'class_libraries',
      'group_goals', 'audit_log', 'user_quotas', 'user_quota_usage', 'reports', 'digest_settings'];
    for (const t of tables) {
      assert.ok(migration.includes('create table if not exists public.' + t + ' ('), 'migration creates ' + t);
      assert.ok(new RegExp('public\\.' + t + '[\\s\\S]{0,300}row level security').test(migration) || migration.includes('alter table public.' + t + ' enable row level security'), t + ' has RLS');
    }
    assert.ok(!/drop table/i.test(migration), 'migration is additive');
    assert.ok(migration.includes("select 'digest_settings', count(*)"), 'migration verification includes digest settings');
    console.log('migration tables + RLS ok');

    const app = read('index.html');
    const fns = ['postSignInHooks', 'startCheckout', 'openBillingPortal', 'refreshPlan', 'forgotPasswordModal',
      'sendPasswordReset', 'passwordResetModal', 'submitNewPassword', 'recordTermsAcceptance', 'handleLaunchParams',
      'toggleDigest', 'refreshDigestOptIn', 'sendDigestNow', 'enablePush', 'sendTestPush', 'refreshPushStatus',
      'initMonitoring', 'sentryCapture', 'analyticsEvent', 'maybeOnboarding', 'onboardingStep',
      'renderStorageMeter', 'renderSyllabus', 'syllabusAdd', 'classLibraryAdd', 'groupGoalsAdd'];
    for (const fn of fns) {
      assert.ok(new RegExp('(async\\s+)?function\\s+' + fn + '\\s*\\(').test(app), 'app defines ' + fn);
    }
    for (const needle of ['id="signupTerms"', 'id="pageSyllabus"', 'id="digestOptIn"', 'id="storageBar"',
      "'/api/checkout'", "'/api/portal'", "'/api/digest'", "'/api/push-subscribe'", "'/api/push-send'",
      "Authorization: 'Bearer ' + SB.tok", "'/?reset=1'", "checkout === 'success'"]) {
      assert.ok(app.includes(needle), 'app wires ' + needle);
    }
    assert.ok(!/password\s*=\s*['"][^'"]+['"]/i.test(app.slice(app.indexOf('function forgotPasswordModal'), app.indexOf('function forgotPasswordModal') + 4000)), 'recovery UI never hardcodes a password');
    console.log('app launch hooks ok');

    const sw = read('sw.js');
    assert.ok(sw.includes("const CACHE = 'studynest-v2'"), 'service worker cache bumped');
    assert.ok(sw.includes("addEventListener('push'") && sw.includes("addEventListener('notificationclick'"), 'push handlers registered');
    assert.ok(sw.includes('candidate.origin === location.origin') && sw.includes('target.origin !== location.origin'), 'notification URLs stay same-origin');
    console.log('service worker push ok');

    const pricing = read('pricing.html');
    assert.ok(pricing.includes('href="/?plan=pro"') && pricing.includes('href="/?plan=circle"'), 'pricing deep-links to plan checkout');
    assert.ok(pricing.includes('Stripe') && pricing.includes('Card data never touches StudyNest'), 'payment safety is explained');
    assert.ok(pricing.includes('mailto:pranav.websitedev@gmail.com') && !/<blockquote|<q\b/i.test(pricing), 'no quote blocks that could be fabricated testimonials');
    const cfgFile = JSON.parse(read('vercel.json'));
    if (cfgFile.functions && cfgFile.functions['api/digest.js']) {
      assert.ok([10, 20, 60].includes(cfgFile.functions['api/digest.js'].maxDuration), 'digest function timeout is a supported value');
    }
    console.log('pricing + deploy config ok');

    // ---- Single-function gateway (Hobby function limit) ----
    const gateway = require('../api/gateway');
    assert.strictEqual(gateway.config.api.bodyParser, false, 'gateway keeps raw request bytes');
    await withEnv({}, async () => {
      const r = response();
      await gateway({ method: 'GET', query: { route: 'health' } }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(r.body.service, 'StudyNest');
      const unknown = response();
      await gateway({ method: 'GET', query: { route: 'nope' } }, unknown);
      assert.strictEqual(unknown.statusCode, 404);
    });

    // Stripe signs exact bytes; a streamed payload with whitespace must verify
    // without the gateway reserializing it through JSON.parse/JSON.stringify.
    const rawEvent = '{ "id": "evt_raw", "type": "checkout.session.completed", "data": { "object": { "client_reference_id": "u-1", "metadata": { "plan": "pro" } } } }';
    await withEnv({ STRIPE_WEBHOOK_SECRET: 'whsec_dummy' }, async () => {
      setFetch(() => R(200, []));
      const t = String(Math.floor(Date.now() / 1000));
      const sig = crypto.createHmac('sha256', 'whsec_dummy').update(t + '.' + rawEvent).digest('hex');
      const req = {
        method: 'POST',
        query: { route: 'stripe' },
        headers: { 'stripe-signature': 't=' + t + ',v1=' + sig },
        [Symbol.asyncIterator]: async function* () {
          yield Buffer.from(rawEvent.slice(0, 24));
          yield Buffer.from(rawEvent.slice(24));
        }
      };
      const r = response();
      await gateway(req, r);
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(r.body.handled, true, 'streamed Stripe bytes verified');
    });
    console.log('API gateway + raw Stripe body ok');

    // ---- Public health probe ----
    const health = require('../lib/health');
    await withEnv({}, async () => {
      const r = response();
      await health({ method: 'GET' }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.deepStrictEqual({ email: r.body.email, checkout: r.body.checkout, push: r.body.push, supabase: r.body.supabase, serviceRole: r.body.serviceRole },
        { email: false, checkout: false, push: false, supabase: false, serviceRole: false });
      assert.ok(!JSON.stringify(r.body).includes('supabase.co'), 'health does not leak URLs');
      const bad = response();
      await health({ method: 'POST' }, bad);
      assert.strictEqual(bad.statusCode, 405);
    });
    await withEnv({ RESEND_API_KEY: 're_dummy', STRIPE_SECRET_KEY: 'sk_dummy', VAPID_PUBLIC_KEY: 'vapid_dummy', SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'svc_dummy' }, async () => {
      const r = response();
      await health({ method: 'GET' }, r);
      assert.strictEqual(r.body.email, true);
      assert.strictEqual(r.body.checkout, true);
      assert.strictEqual(r.body.push, true);
      assert.strictEqual(r.body.supabase, true);
      assert.strictEqual(r.body.serviceRole, true);
      const out = JSON.stringify(r.body);
      assert.ok(!out.includes('re_dummy') && !out.includes('sk_dummy') && !out.includes('vapid_dummy') && !out.includes('svc_dummy'), 'health reports flags, never values');
    });
    console.log('health flags ok');

    // ---- Public config flags ----
    const config = require('../api/config');
    await withEnv({
      SENTRY_DSN: 'https://public@sentry.example/1', VAPID_PUBLIC_KEY: 'vapid_public_dummy',
      STRIPE_SECRET_KEY: 'sk_dummy', STRIPE_PRO_PRICE_ID: 'price_pro_dummy',
      NOTIFY_FROM: 'StudyNest <hello@example.com>', ANALYTICS_ID: 'aid_dummy'
    }, async () => {
      const r = response();
      config({}, r);
      assert.strictEqual(r.body.sentryDsn, 'https://public@sentry.example/1');
      assert.strictEqual(r.body.vapidPublicKey, 'vapid_public_dummy');
      assert.strictEqual(r.body.checkoutEnabled, true);
      assert.strictEqual(r.body.newsletterEnabled, true);
      assert.strictEqual(r.body.analyticsId, 'aid_dummy');
      const out = JSON.stringify(r.body);
      assert.ok(!out.includes('sk_dummy') && !out.includes('price_pro_dummy'), 'config never exposes secret/price keys');
    });
    console.log('public config flags ok');

    // ---- Checkout ----
    const checkout = require('../lib/checkout');
    await withEnv({}, async () => {
      setFetch(url => authFetch(url));
      let r = response(); await checkout({ method: 'GET' }, r); assert.strictEqual(r.statusCode, 405);
      r = response(); await checkout({ method: 'POST', body: { plan: 'enterprise' }, headers: {} }, r); assert.strictEqual(r.statusCode, 400);
      r = response(); await checkout({ method: 'POST', body: { plan: 'pro' }, headers: {} }, r); assert.strictEqual(r.statusCode, 401);
      r = response(); await checkout({ method: 'POST', body: { plan: 'pro' }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 503); assert.ok(/founding-member/.test(r.body.error), 'graceful fallback when Stripe is unset');
    });
    await withEnv({ STRIPE_SECRET_KEY: 'sk_dummy', STRIPE_PRO_PRICE_ID: 'price_pro_dummy' }, async () => {
      setFetch(url => /\/auth\/v1\/user/.test(url) ? R(200, { id: 'u-1', email: 'student@example.com' }) : R(200, { url: 'https://checkout.stripe.com/c/pay/cs_dummy' }));
      const r = response();
      await checkout({ method: 'POST', body: { plan: 'pro' }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.ok(r.body.url.startsWith('https://checkout.stripe.com/'));
      const form = new URLSearchParams(lastFetch.opt.body);
      assert.strictEqual(form.get('client_reference_id'), 'u-1');
      assert.strictEqual(form.get('metadata[plan]'), 'pro');
      assert.ok(form.get('success_url').includes('checkout=success'));
      assert.ok(!lastFetch.opt.body.includes('card_number'), 'no card data is sent to StudyNest');
    });
    console.log('checkout guards + Stripe session ok');

    // ---- Billing portal ----
    const portal = require('../lib/portal');
    await withEnv({}, async () => {
      setFetch(url => authFetch(url));
      let r = response(); await portal({ method: 'GET' }, r); assert.strictEqual(r.statusCode, 405);
      r = response(); await portal({ method: 'POST', body: {}, headers: {} }, r); assert.strictEqual(r.statusCode, 401);
    });
    await withEnv({ STRIPE_SECRET_KEY: 'sk_dummy' }, async () => {
      setFetch(url => {
        if (/\/auth\/v1\/user/.test(url)) return R(200, { id: 'u-1', email: 'student@example.com' });
        if (/entitlements/.test(url)) return R(200, [{ stripe_customer_id: '' }]);
        return R(200, { url: 'https://billing.stripe.com/session/dummy' });
      });
      const r = response();
      await portal({ method: 'POST', body: {}, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 400);
      assert.ok(/Complete a checkout/.test(r.body.error));
    });
    await withEnv({ STRIPE_SECRET_KEY: 'sk_dummy' }, async () => {
      setFetch(url => {
        if (/\/auth\/v1\/user/.test(url)) return R(200, { id: 'u-1', email: 'student@example.com' });
        if (/entitlements/.test(url)) return R(200, [{ stripe_customer_id: 'cus_dummy' }]);
        return R(200, { url: 'https://billing.stripe.com/session/dummy' });
      });
      const r = response();
      await portal({ method: 'POST', body: {}, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 200);
      const form = new URLSearchParams(lastFetch.opt.body);
      assert.strictEqual(form.get('customer'), 'cus_dummy');
      assert.ok(form.get('return_url').includes('billing=done'));
    });
    console.log('billing portal guards + session ok');

    // ---- Web Push config / subscribe / send ----
    const pushConfig = require('../lib/push-config');
    await withEnv({ VAPID_PRIVATE_KEY: 'private_dummy' }, async () => {
      const r = response();
      await pushConfig({ method: 'GET' }, r);
      assert.strictEqual(r.body.enabled, false);
      assert.strictEqual(r.body.vapidPublicKey, null);
      assert.ok(!JSON.stringify(r.body).includes('private_dummy'), 'private VAPID key is never returned');
    });
    await withEnv({ VAPID_PUBLIC_KEY: 'vapid_public_dummy', VAPID_PRIVATE_KEY: 'private_dummy' }, async () => {
      const r = response();
      await pushConfig({ method: 'GET' }, r);
      assert.strictEqual(r.body.enabled, true);
      assert.strictEqual(r.body.vapidPublicKey, 'vapid_public_dummy');
      assert.ok(!JSON.stringify(r.body).includes('private_dummy'));
    });
    const pushSubscribe = require('../lib/push-subscribe');
    await withEnv({}, async () => {
      setFetch(url => authFetch(url));
      let r = response();
      await pushSubscribe({ method: 'POST', body: { subscription: { endpoint: 'http://insecure.example/push', keys: { p256dh: 'a', auth: 'b' } } }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 400);
      r = response();
      await pushSubscribe({ method: 'POST', body: { subscription: { endpoint: 'https://push.example/a', keys: {} } }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 400);
      r = response();
      await pushSubscribe({ method: 'POST', body: { subscription: { endpoint: 'https://push.example/a', keys: { p256dh: 'k'.repeat(40), auth: 'a'.repeat(24) } } }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.ok(lastFetch.url.includes('/rest/v1/push_subscriptions'));
      assert.strictEqual(JSON.parse(lastFetch.opt.body).user_id, 'u-1');
    });
    const pushSend = require('../lib/push-send');
    await withEnv({}, async () => {
      setFetch(url => authFetch(url));
      const r = response();
      await pushSend({ method: 'POST', body: { title: 'Test', body: 'Hi' }, headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.body.skipped, true, 'push without VAPID keys is skipped, not fatal');
    });
    console.log('push config, subscribe + send guards ok');

    // ---- Weekly digest ----
    const digest = require('../lib/digest');
    await withEnv({}, async () => {
      setFetch(() => { throw new Error('No fetch expected for unauthenticated digest'); });
      let r = response(); await digest({ method: 'POST', body: {}, headers: {} }, r); assert.strictEqual(r.statusCode, 401);
      r = response(); await digest({ method: 'GET', headers: {} }, r); assert.strictEqual(r.statusCode, 401);
    });
    await withEnv({}, async () => {
      setFetch(() => R(200, { id: 'u-1', email: 'student@studynest.local' }));
      const r = response();
      await digest({ method: 'POST', headers: { authorization: 'Bearer tok' } }, r);
      assert.strictEqual(r.statusCode, 400);
      assert.ok(/real email/i.test(r.body.error), 'undeliverable .local address is rejected with a clear message');
    });
    await withEnv({ CRON_SECRET: 'cron_dummy' }, async () => {
      setFetch(() => R(200, []));
      const r = response();
      await digest({ method: 'GET', headers: { 'x-cron-secret': 'cron_dummy' } }, r);
      assert.strictEqual(r.statusCode, 503);
      assert.ok(/service role/i.test(r.body.error));
    });
    await withEnv({ CRON_SECRET: 'cron_dummy', SUPABASE_SERVICE_ROLE_KEY: 'service_dummy' }, async () => {
      setFetch(() => R(200, []));
      const r = response();
      await digest({ method: 'GET', headers: { 'x-cron-secret': 'cron_dummy' } }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.ok(lastFetch.url.includes('day_of_week=eq.' + new Date().getUTCDay()), 'daily cron filters each user to their digest weekday');
      assert.deepStrictEqual({ sent: r.body.sent, skipped: r.body.skipped, failed: r.body.failed }, { sent: 0, skipped: 0, failed: 0 });
      const forced = response();
      await digest({ method: 'GET', query: { force: '1' }, headers: { 'x-cron-secret': 'cron_dummy' } }, forced);
      assert.strictEqual(forced.statusCode, 200);
      assert.ok(!lastFetch.url.includes('day_of_week='), 'manual force sends every opted-in user');
    });
    await withEnv({ CRON_SECRET: 'cron_dummy', SUPABASE_SERVICE_ROLE_KEY: 'service_dummy', BREVO_API_KEY: 'xkeysib_dummy', RESEND_API_KEY: 're_dummy', NOTIFY_FROM: 'StudyNest <sender@gmail.com>' }, async () => {
      const calls = [];
      setFetch((url) => {
        calls.push(url);
        if (url.includes('/rest/v1/digest_settings')) return R(200, [{ user_id: 'u-1', day_of_week: new Date().getUTCDay() }]);
        if (url.includes('/auth/v1/admin/users/')) return R(200, { email: 'student@example.com' });
        if (url.includes('/rest/v1/profiles')) return R(200, [{ username: 'student', name: 'Student' }]);
        if (url.includes('/rest/v1/user_data')) return R(200, []);
        if (url.includes('api.brevo.com')) return R(200, { messageId: 'm-1' });
        if (url.includes('api.resend.com')) return R(200, { id: 'r-1' });
        return R(200, []);
      });
      const r = response();
      await digest({ method: 'GET', headers: { 'x-cron-secret': 'cron_dummy' } }, r);
      assert.strictEqual(r.body.sent, 1);
      assert.ok(calls.some(u => u.includes('api.brevo.com')), 'digest uses Brevo first');
      assert.ok(!calls.some(u => u.includes('api.resend.com')), 'digest does not double-send after Brevo succeeds');
    });
    console.log('digest auth + cron guards ok');

    // ---- Privacy-friendly analytics ----
    const analytics = require('../lib/analytics');
    await withEnv({}, async () => {
      const r = response();
      await analytics({ method: 'POST', body: { aid: 'aid_dummy', event: 'app_open', page: '/' } }, r);
      assert.strictEqual(r.body.skipped, true);
    });
    await withEnv({ ANALYTICS_ID: 'aid_dummy' }, async () => {
      const logs = [], orig = console.log;
      console.log = (...a) => logs.push(a.join(' '));
      try {
        let r = response();
        await analytics({ method: 'POST', body: { aid: 'wrong', event: 'app_open', page: '/' } }, r);
        assert.strictEqual(r.body.skipped, true);
        r = response();
        await analytics({ method: 'POST', body: { aid: 'aid_dummy', event: 'app_open', page: '/notes?secret=abc', plan: 'pro', email: 'student@example.com' } }, r);
        assert.strictEqual(r.statusCode, 204);
        assert.strictEqual(logs.length, 1);
        assert.ok(!logs[0].includes('student@example.com') && !logs[0].includes('secret') && !logs[0].includes('aid_dummy'), 'only event/page/plan are logged');
      } finally { console.log = orig; }
    });
    console.log('analytics privacy ok');

    // ---- Stripe webhook signature ----
    const stripe = require('../lib/stripe');
    const event = JSON.stringify({ id: 'evt_dummy', type: 'checkout.session.completed', data: { object: { client_reference_id: 'u-1', metadata: { plan: 'pro' }, customer: 'cus_dummy' } } });
    await withEnv({}, async () => {
      const r = response();
      await stripe({ method: 'POST', body: event, headers: {} }, r);
      assert.strictEqual(r.statusCode, 400);
      assert.ok(/signature/i.test(r.body.error));
    });
    await withEnv({ STRIPE_WEBHOOK_SECRET: 'whsec_dummy' }, async () => {
      setFetch(() => R(200, []));
      const t = String(Math.floor(Date.now() / 1000));
      const sig = crypto.createHmac('sha256', 'whsec_dummy').update(t + '.' + event).digest('hex');
      let r = response();
      await stripe({ method: 'POST', body: event, headers: { 'stripe-signature': 't=' + t + ',v1=deadbeef' } }, r);
      assert.strictEqual(r.statusCode, 400);
      r = response();
      await stripe({ method: 'POST', body: event, headers: { 'stripe-signature': 't=' + t + ',v1=' + sig } }, r);
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(r.body.handled, true);
      assert.ok(lastFetch.url.includes('/rest/v1/entitlements'));
      const row = JSON.parse(lastFetch.opt.body);
      assert.strictEqual(row.user_id, 'u-1');
      assert.strictEqual(row.plan, 'pro');
      assert.strictEqual(row.status, 'active');
    });
    console.log('Stripe webhook signature + entitlement write ok');

    console.log('LAUNCH FEATURES ALL PASSED');
  } finally {
    global.fetch = realFetch;
  }
})().catch(e => { console.error('FAIL', e.stack || e); process.exit(1); });
