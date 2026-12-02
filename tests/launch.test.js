// Launch-readiness tests: public pages, SEO, rewrites and email delivery API.
// Run: node tests/launch.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

function response() {
  const r = { headers: {}, statusCode: 200, body: null };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = c => { r.statusCode = c; return r; };
  r.json = v => { r.body = v; return r; };
  r.end = () => r;
  return r;
}

(async () => {
  // Public launch pages
  for (const [file, needles] of Object.entries({
    'terms.html': ['Terms of Service', '13 years old', 'AI tutor', 'Delete my account and data'],
    'privacy.html': ['Privacy Policy', 'Supabase', 'localStorage', 'Delete my account'],
    'refund.html': ['Refund', '7 days', 'cancel'],
    'pricing.html': ['$0 forever', '$4 / month', 'FAQPage', 'founding-member', '/?plan=pro', '/?plan=circle', 'card data never touches StudyNest'],
    'changelog.html': ['Changelog', "What's next", 'Resend domain', 'Stripe keys', 'VAPID keys', 'Sentry DSN'],
    'status.html': ['Status', '/api/health', 'Live check unavailable', 'Ready', 'Not configured', 'serviceRole', 'Server-side quotas & digest']
  })) {
    const html = read(file);
    for (const n of needles) assert.ok(html.includes(n), file + ' contains ' + n);
    assert.ok(/<meta name="description"/.test(html), file + ' has a description');
    assert.ok(/<link rel="icon"/.test(html), file + ' has a favicon');
    assert.ok(html.includes('pranav.websitedev@gmail.com'), file + ' has contact details');
    assert.ok(html.includes('href="/changelog"') && html.includes('href="/status"'), file + ' links to changelog + status');
    console.log(file + ' ok');
  }

  // Sitemap / robots / rewrites
  const map = read('sitemap.xml');
  for (const p of ['/', '/pdfs', '/pricing', '/changelog', '/status', '/terms', '/privacy', '/refund']) assert.ok(map.includes(p), 'sitemap has ' + p);
  assert.ok(read('robots.txt').includes('Sitemap:'), 'robots points to sitemap');
  const cfg = JSON.parse(read('vercel.json'));
  for (const src of ['/admin', '/admin/(.*)', '/pdfs', '/pricing', '/changelog', '/status', '/terms', '/privacy', '/refund', '/favicon.ico']) {
    assert.ok(cfg.rewrites.some(r => r.source === src), 'rewrite for ' + src);
  }
  for (const route of ['analytics', 'checkout', 'digest', 'health', 'portal', 'push-config', 'push-send', 'push-subscribe', 'stripe']) {
    const name = '/api/' + route;
    assert.ok(cfg.rewrites.some(r => r.source === name && r.destination === '/api/gateway?route=' + route), 'gateway rewrite for ' + name);
  }
  assert.ok(read('admin.html').includes('https://studynest-admin.vercel.app/') && read('admin.html').includes('window.location.replace'), '/admin redirects to canonical admin');
  assert.ok(Array.isArray(cfg.crons), 'digest cron is configured');
  assert.ok(cfg.crons.some(c => c.path === '/api/digest' && /^0 7 \* \* (\*|1)$/.test(c.schedule)), 'digest cron schedule is Hobby-safe');
  const app = read('index.html');
  assert.ok(/<meta property="og:title"/.test(app) && /<meta name="description"/.test(app), 'app has social + SEO metadata');
  assert.ok(app.includes('href="/terms"') && app.includes('href="/pricing"'), 'app links to legal + pricing pages');
  assert.ok(app.includes('saveContactEmail') && app.includes('sendTestEmail'), 'app can capture a contact email and send a test email');
  console.log('sitemap, robots, rewrites + app metadata ok');

  // Email API
  const notify = require('../api/notify');
  const status = require('../api/email-status');
  const realFetch = global.fetch;
  const calls = [];
  global.fetch = async (url, opt) => {
    calls.push({ url, opt });
    return { ok: true, status: 200, json: async () => ({ id: 'sent_1', messageId: 'sent_1' }) };
  };
  const env = process.env;
  const saved = { RESEND_API_KEY: env.RESEND_API_KEY, BREVO_API_KEY: env.BREVO_API_KEY, EMAIL_WEBHOOK_URL: env.EMAIL_WEBHOOK_URL, NOTIFY_FROM: env.NOTIFY_FROM };
  delete env.RESEND_API_KEY; delete env.BREVO_API_KEY; delete env.EMAIL_WEBHOOK_URL; delete env.NOTIFY_FROM;

  let r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Hi' }, headers: {} }, r);
  assert.strictEqual(r.statusCode, 401, 'anonymous email blocked');

  r = response();
  await notify({ method: 'POST', body: { to: 'not-an-email', subject: 'Hi' }, headers: { authorization: 'Bearer x' } }, r);
  assert.strictEqual(r.statusCode, 400, 'bad recipient rejected');

  r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Approved', text: 'Line one\nLine two' }, headers: { authorization: 'Bearer token' } }, r);
  assert.strictEqual(r.body.skipped, true, 'no provider => skipped, no crash');
  assert.ok(calls[0].url.includes('/auth/v1/user'), 'session is verified with Supabase');

  env.RESEND_API_KEY = 're_test';
  r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Approved', text: 'Good news' }, headers: { authorization: 'Bearer token' } }, r);
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.provider, 'resend');
  const sent = JSON.parse(calls[calls.length - 1].opt.body);
  assert.ok(sent.html.includes('StudyNest') && sent.html.includes('Good news'), 'branded HTML included');
  assert.strictEqual(sent.to[0], 'student@example.com');

  // Brevo is preferred when both keys are present (no domain required).
  env.BREVO_API_KEY = 'xkeysib_test';
  env.NOTIFY_FROM = 'StudyNest <pranav.websitedev@gmail.com>';
  r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Approved', text: 'Good news' }, headers: { authorization: 'Bearer token' } }, r);
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.provider, 'brevo', 'Brevo wins when both keys exist');
  const brevoCall = calls[calls.length - 1];
  assert.ok(brevoCall.url.includes('api.brevo.com'), 'Brevo endpoint used');
  const brevoBody = JSON.parse(brevoCall.opt.body);
  assert.strictEqual(brevoBody.sender.email, 'pranav.websitedev@gmail.com');
  assert.strictEqual(brevoBody.sender.name, 'StudyNest');
  assert.strictEqual(brevoBody.to[0].email, 'student@example.com');

  // A Brevo rejection falls through to Resend instead of losing the email.
  global.fetch = async (url, opt) => {
    calls.push({ url, opt });
    if (String(url).includes('api.brevo.com')) return { ok: false, status: 400, json: async () => ({ message: 'sender not verified' }) };
    return { ok: true, status: 200, json: async () => ({ id: 'sent_fallback', messageId: 'sent_fallback' }) };
  };
  const beforeFallback = calls.length;
  r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Approved', text: 'Good news' }, headers: { authorization: 'Bearer token' } }, r);
  assert.strictEqual(r.body.ok, true);
  assert.strictEqual(r.body.provider, 'resend', 'falls back to Resend when Brevo fails');
  const attempted = calls.slice(beforeFallback).map(c => String(c.url));
  assert.ok(attempted.some(u => u.includes('api.brevo.com')), 'Brevo attempted first');
  assert.ok(attempted.some(u => u.includes('api.resend.com')), 'Resend attempted after Brevo failed');
  global.fetch = async (url, opt) => {
    calls.push({ url, opt });
    return { ok: true, status: 200, json: async () => ({ id: 'sent_1', messageId: 'sent_1' }) };
  };

  r = response();
  await status({}, r);
  assert.strictEqual(r.body.provider, 'brevo');
  assert.strictEqual(r.body.fallback, 'resend');
  assert.strictEqual(r.body.sandbox, false);
  assert.strictEqual(r.body.misconfigured, false);
  assert.strictEqual(r.body.senderDomain, 'gmail.com');

  env.NOTIFY_FROM = 'StudyNest <onboarding@resend.dev>';
  r = response();
  await status({}, r);
  assert.strictEqual(r.body.misconfigured, true, 'Brevo with a resend.dev sender is flagged');
  assert.ok(/verified in Brevo/i.test(r.body.hint), 'misconfiguration hint names Brevo');
  assert.ok(!JSON.stringify(r.body).includes('onboarding@'), 'status never leaks the full sender address');

  delete env.BREVO_API_KEY;
  delete env.RESEND_API_KEY;
  env.EMAIL_WEBHOOK_URL = 'https://hooks.example.com/mail';
  r = response();
  await notify({ method: 'POST', body: { to: 'student@example.com', subject: 'Approved', text: 'Hi' }, headers: { authorization: 'Bearer token' } }, r);
  assert.strictEqual(r.body.provider, 'webhook');
  assert.ok(calls[calls.length - 1].url.includes('hooks.example.com'));

  r = response();
  await status({}, r);
  assert.strictEqual(r.body.enabled, true);
  assert.strictEqual(r.body.provider, 'webhook');
  assert.ok(!JSON.stringify(r.body).includes('hooks.example.com'), 'status never leaks the secret URL');
  delete env.EMAIL_WEBHOOK_URL;

  env.RESEND_API_KEY = 're_test';
  env.NOTIFY_FROM = 'StudyNest <onboarding@resend.dev>';
  r = response();
  await status({}, r);
  assert.strictEqual(r.body.sandbox, true, 'sandbox sender is flagged');
  assert.strictEqual(r.body.senderDomain, 'resend.dev');
  assert.ok(/account owner/i.test(r.body.hint), 'sandbox hint explains the limit');
  assert.ok(!JSON.stringify(r.body).includes('onboarding@'), 'status never leaks the full sender address');

  env.NOTIFY_FROM = 'StudyNest <updates@studynest.app>';
  r = response();
  await status({}, r);
  assert.strictEqual(r.body.sandbox, false, 'verified custom domain is not sandboxed');
  assert.strictEqual(r.body.senderDomain, 'studynest.app');
  delete env.RESEND_API_KEY;

  r = response();
  await status({}, r);
  assert.strictEqual(r.body.enabled, false);

  for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete env[k]; else env[k] = v; }
  global.fetch = realFetch;
  console.log('email API ok');
  console.log('LAUNCH ALL PASSED');
})().catch(e => { console.error('FAIL', e.stack || e); process.exit(1); });
