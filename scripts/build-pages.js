// Generates the public launch pages from one shared template.
// Run from the StudyNest folder: node scripts/build-pages.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const CONTACT = 'pranav.websitedev@gmail.com';
const DATE = '29 November 2026';

const style = `
:root{--bg:#0f0f1a;--card:#16213e;--text:#e2e8f0;--muted:#94a3b8;--accent:#00f5c8;--border:rgba(255,255,255,.09)}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--text);font:15px/1.7 'Segoe UI',system-ui,sans-serif;padding-bottom:60px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
.wrap{max-width:780px;margin:auto;padding:0 18px}
header{border-bottom:1px solid var(--border);background:rgba(15,15,26,.92);backdrop-filter:blur(8px);position:sticky;top:0;z-index:5}
.headin{max-width:780px;margin:auto;padding:14px 18px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.brand{font-weight:800;font-size:1.05rem;color:var(--accent);margin-right:auto}
nav{display:flex;gap:14px;font-size:.8rem;flex-wrap:wrap}
h1{font-size:1.8rem;margin:30px 0 6px;letter-spacing:-.5px}
.updated{color:var(--muted);font-size:.8rem;margin-bottom:24px}
.card{background:var(--card);border:1px solid var(--border);border-radius:16px;padding:22px;margin:18px 0}
h2{font-size:1.12rem;margin:26px 0 8px;color:var(--accent)}
h3{font-size:1rem;margin:18px 0 6px}
p,li{color:#cbd5e1}ul,ol{padding-left:22px;margin:8px 0}li{margin:5px 0}
.lead{font-size:1rem;color:var(--muted)}
.toc{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}
.toc a{background:var(--border);padding:6px 11px;border-radius:99px;font-size:.78rem}
.table{display:grid;grid-template-columns:1.4fr repeat(3,1fr);gap:1px;background:var(--border);border:1px solid var(--border);border-radius:12px;overflow:hidden;font-size:.84rem}
.table>div{background:var(--card);padding:12px}
.table .h{font-weight:700;color:var(--accent);background:#111c33}
.yes{color:#22c55e}.no{color:var(--muted)}
.btn{display:inline-block;background:var(--accent);color:#04120f;font-weight:800;padding:11px 20px;border-radius:12px;margin-top:14px}
.btn:hover{text-decoration:none;filter:brightness(1.08)}
.btn2{display:inline-block;background:transparent;color:var(--accent);font-weight:700;padding:10px 18px;border-radius:12px;margin-top:14px;border:1px solid rgba(0,245,200,.35)}
.btn2:hover{text-decoration:none;background:rgba(0,245,200,.08)}
.cta-row{display:flex;gap:12px;flex-wrap:wrap;margin-top:14px}
.note{font-size:.82rem;color:var(--muted);margin-top:10px}
.proof{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:14px 0}
.proof div{background:#111c33;border:1px solid var(--border);border-radius:12px;padding:12px;text-align:center}
.proof b{display:block;color:var(--accent);font-size:1.15rem}
.proof span{font-size:.78rem;color:var(--muted)}
.status-grid{display:grid;gap:12px}
.status-item{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#111c33;border:1px solid var(--border);border-radius:12px;padding:14px 16px}
.status-item .label{font-weight:600}
.status-item .desc{font-size:.8rem;color:var(--muted);font-weight:400}
.pill{font-size:.78rem;font-weight:700;padding:5px 10px;border-radius:99px;white-space:nowrap}
.pill.ok{background:rgba(34,197,94,.15);color:#22c55e}
.pill.bad{background:rgba(148,163,184,.15);color:#94a3b8}
.pill.wait{background:rgba(251,191,36,.12);color:#fbbf24}
footer{border-top:1px solid var(--border);margin-top:40px;padding:22px 0;color:var(--muted);font-size:.8rem;text-align:center}
@media(max-width:620px){h1{font-size:1.5rem}.table{grid-template-columns:1.2fr repeat(3,1fr);font-size:.72rem}.table>div{padding:8px}}
`;

function page(title, description, body, schema) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} — StudyNest</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title} — StudyNest"><meta property="og:description" content="${description}">
<meta property="og:type" content="website"><meta name="twitter:card" content="summary">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#0f0f1a">
<style>${style}</style>
${schema ? `<script type="application/ld+json">${JSON.stringify(schema)}</script>` : ''}
</head><body>
<header><div class="headin"><a class="brand" href="/">📚 StudyNest</a><nav>
<a href="/pricing">Plans</a><a href="/changelog">Changelog</a><a href="/status">Status</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/refund">Refunds</a>
</nav></div></header>
<main class="wrap">${body}
<footer>© 2026 StudyNest · Built for students · Questions? <a href="mailto:${CONTACT}">${CONTACT}</a></footer>
</main></body></html>
`;
}

const terms = page('Terms of Service', 'The rules for using StudyNest, a free study companion for students.', `
<h1>Terms of Service</h1><div class="updated">Last updated ${DATE}</div>
<div class="card"><p class="lead">StudyNest is a study tools app for students. By creating an account you agree to these terms. If you do not agree, do not create an account.</p></div>
<div class="toc"><a href="#who">1. Who can use it</a><a href="#account">2. Your account</a><a href="#conduct">3. Acceptable use</a><a href="#content">4. Your content</a><a href="#ai">5. AI tutor</a><a href="#paid">6. Paid plans</a><a href="#liability">7. Liability</a><a href="#changes">8. Changes</a></div>
<h2 id="who">1. Who can use it</h2><p>StudyNest is intended for students. You must be at least 13 years old, or have permission from a parent or teacher. If you are under 18, ask a parent or guardian before sharing personal information.</p>
<h2 id="account">2. Your account</h2><p>Keep your password private. You are responsible for activity under your login. We support Google, GitHub and email sign-in. You can delete your account at any time from Settings → Delete my account and data, which removes your account and its data.</p>
<h2 id="conduct">3. Acceptable use</h2><ul><li>Do not upload illegal, harmful, hateful or sexually explicit material.</li><li>Do not upload other people's copyrighted books, videos or notes without permission.</li><li>Do not harass other students, spam, cheat, or try to break the service.</li><li>Do not use the AI tutor to generate content for live exams or to violate your school's rules.</li></ul><p>Admins may decline or remove uploads and suspend accounts that break these rules.</p>
<h2 id="content">4. Your content</h2><p>You keep ownership of the notes, homework, chat messages and videos you upload. You give StudyNest a limited licence to store and display them only to provide the service (and, for submitted videos, to let an admin review them). You can export or delete your data at any time.</p>
<h2 id="ai">5. AI tutor</h2><p>The tutor sends your question and a short profile (class, board, medium, weak subjects) to AI providers to generate an answer. It can be wrong. Check important facts against your textbook or official exam website. Never share passwords, addresses, phone numbers or other sensitive personal data with the tutor.</p>
<h2 id="paid">6. Paid plans</h2><p>When paid plans are offered, payment is handled by our payment provider. Prices, included features and renewal terms are shown on the <a href="/pricing">Plans page</a> before you pay. Digital content is delivered immediately, so refunds are handled under our <a href="/refund">Refund Policy</a>. We may change prices for future billing periods with notice.</p>
<h2 id="liability">7. Liability</h2><p>StudyNest is provided "as is". We work hard to keep it available and accurate, but we are not liable for lost study time, exam results, or third-party websites linked from the app. Nothing here removes rights you have under applicable law.</p>
<h2 id="changes">8. Changes</h2><p>We may update these terms. Material changes will be shown in the app. Continued use after a change means you accept the updated terms. Contact <a href="mailto:${CONTACT}">${CONTACT}</a> with questions.</p>
`);

const privacy = page('Privacy Policy', 'How StudyNest stores, syncs and protects your study data.', `
<h1>Privacy Policy</h1><div class="updated">Last updated ${DATE}</div>
<div class="card"><p class="lead">Short version: your study data belongs to you. It is stored under your own account, never sold, and never used for ads. Passwords are stored as salted hashes, never as plain text.</p></div>
<div class="toc"><a href="#collect">1. What we collect</a><a href="#why">2. Why</a><a href="#where">3. Where it lives</a><a href="#ai-data">4. AI tutor</a><a href="#cookies">5. Storage &amp; cookies</a><a href="#sharing">6. Sharing</a><a href="#rights">7. Your rights</a><a href="#security">8. Security</a></div>
<h2 id="collect">1. What we collect</h2><ul><li><b>Account:</b> name, username, password hash, and email when you provide one (Google/GitHub sign-in gives us your email).</li><li><b>Study data:</b> notes, folders, question papers, homework, timetable, flashcards, quizzes, focus sessions, goals, streaks, badges, library and video progress.</li><li><b>Uploads:</b> images, profile photo and videos you choose to upload.</li><li><b>Support:</b> the content of messages you send us by email.</li></ul><p>We do not ask for your phone number, home address or payment card details; payments are handled by the payment provider.</p>
<h2 id="why">2. Why we use it</h2><p>To show your own data back to you, sync it across your devices, let friends and admins interact where you choose, moderate submitted videos, and improve the app. We do not sell data or run behavioural ads.</p>
<h2 id="where">3. Where it lives</h2><p>Accounts and synced study data are stored in Supabase (PostgreSQL with row-level security) in the project used by StudyNest. Uploaded files live in Supabase Storage. Every row is restricted to the signed-in owner, except data you explicitly share (friend messages) or admin-only tables. A local copy is kept on your device so the app works offline; deleting your account removes your cloud data.</p>
<h2 id="ai-data">4. AI tutor</h2><p>When you ask the tutor a question we send the question, recent chat context and a short study profile (class, board, stream, medium, target exam, subjects you find hard, preferred explanation style) to an AI provider. We do not send your password or your whole account. Provider responses are not used to train models by us.</p>
<h2 id="cookies">5. Local storage &amp; cookies</h2><p>The app uses localStorage and IndexedDB for offline access and a service worker for install/offline support. Supabase uses a session token to keep you signed in. We do not use advertising or tracking cookies.</p>
<h2 id="sharing">6. Sharing</h2><p>Other students only see what you choose to share: your display name in study room seats and chats you start. Admins can see account and moderation data to run the service. We never sell or rent your information.</p>
<h2 id="rights">7. Your rights</h2><p>You can download everything in JSON and PDF from Settings → Download my data, correct your profile, or delete your account and data from Settings → Delete my account and data. For requests, email <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
<h2 id="security">8. Security</h2><p>Passwords are salted PBKDF2 hashes. An account cannot be suspended or promoted by editing local data because role and suspension are read from the server. We still recommend a unique password you do not use elsewhere.</p>
`);

const refund = page('Refund Policy', 'StudyNest refund and cancellation terms for paid plans.', `
<h1>Refund &amp; Cancellation Policy</h1><div class="updated">Last updated ${DATE}</div>
<div class="card"><p class="lead">We want you to feel safe paying for StudyNest. This page explains exactly how cancellations and refunds work.</p></div>
<h2>1. Free access</h2><p>Core tools — notes, homework, study planner, library, videos, streaks, badges, study room and the AI tutor's basic use — remain free. You can try the app before paying anything.</p>
<h2>2. Cancelling a paid plan</h2><p>You can cancel at any time from your payment provider or by emailing <a href="mailto:${CONTACT}">${CONTACT}</a>. Cancellation stops future renewals; access continues until the end of the period you already paid for. We do not lock you into a contract.</p>
<h2>3. Refunds</h2><ul><li><b>Charged by mistake or duplicate charge:</b> full refund, no questions asked.</li><li><b>Technical failure caused by us:</b> full refund for the affected period.</li><li><b>Changed your mind:</b> contact us within 7 days of purchase and we will refund you if you have not used a significant amount of paid features.</li><li><b>Annual plans:</b> after 7 days, refunds are proportional to unused whole months, minus any discounts already applied.</li></ul>
<h2>4. How to ask</h2><p>Email <a href="mailto:${CONTACT}">${CONTACT}</a> with your account username and the date of the charge. We reply within 7 days and process approved refunds through the original payment method (usually 5–10 business days).</p>
<h2>5. Fair use</h2><p>Refunds are not available for accounts suspended for abuse, or for third-party costs (for example your own internet or device). This policy does not remove statutory rights you may have.</p>
<a class="btn" href="mailto:${CONTACT}?subject=StudyNest%20refund%20request">Request a refund →</a>
`);

const pricing = page('Plans & Pricing', 'Simple StudyNest plans — free core tools, optional Pro for power students.', `
<h1>Simple plans, no pressure</h1><div class="updated">Last updated ${DATE} · prices in USD</div>
<div class="card"><p class="lead">Start free. Upgrade only when you want unlimited AI help, deeper insights and team tools. Every plan includes your data on every device, export, and no ads.</p></div>
<div class="table">
<div class="h">Feature</div><div class="h">Free</div><div class="h">Pro</div><div class="h">Study Circle</div>
<div>Notes, homework, timetable</div><div class="yes">✓ Unlimited</div><div class="yes">✓ Unlimited</div><div class="yes">✓ Unlimited</div>
<div>AI tutor</div><div>Daily questions</div><div class="yes">Unlimited</div><div class="yes">Unlimited</div>
<div>Library (103 books / 70 PDFs)</div><div class="yes">✓</div><div class="yes">✓</div><div class="yes">✓</div>
<div>Approved video paths</div><div class="yes">✓</div><div class="yes">✓</div><div class="yes">✓</div>
<div>Goals, streaks, 119 badges</div><div class="yes">✓</div><div class="yes">✓</div><div class="yes">✓</div>
<div>Progress heatmap &amp; insights</div><div>7 days</div><div class="yes">Full history</div><div class="yes">Full history</div>
<div>Friends &amp; study room</div><div class="yes">✓</div><div class="yes">✓</div><div class="yes">✓</div>
<div>Shared class library &amp; group goals</div><div class="no">—</div><div class="no">—</div><div class="yes">✓</div>
<div>Price</div><div class="yes">$0 forever</div><div>$4 / month</div><div>$9 / month</div>
</div>
<div class="card"><h2>Choose a plan</h2>
<p>Checkout opens when enabled; email us for founding-member access. If checkout is available, you will be asked to sign in and StudyNest will start the secure checkout flow for the plan you picked.</p>
<div class="cta-row">
  <a class="btn" href="/?plan=pro">Choose Pro →</a>
  <a class="btn2" href="/?plan=circle">Choose Study Circle →</a>
</div>
<p class="note"><b>Secure payments by Stripe.</b> Card data never touches StudyNest servers. StudyNest only receives payment status needed to manage your plan.</p>
<p class="note">Need founding-member access now? <a href="mailto:${CONTACT}?subject=StudyNest%20founding%20member">Email us</a> with <b>Founding member</b> in the subject and your account username.</p>
</div>
<div class="card"><h2>Real product proof</h2>
<p class="lead">No fake testimonials — just what StudyNest actually includes today.</p>
<div class="proof">
  <div><b>103</b><span>Library books</span></div>
  <div><b>70</b><span>One-click PDFs</span></div>
  <div><b>119</b><span>Badges to earn</span></div>
  <div><b>70</b><span>Curated video lessons</span></div>
  <div><b>Sync</b><span>Cross-device account data</span></div>
</div>
<p class="note">Used StudyNest? <a href="mailto:${CONTACT}?subject=StudyNest%20feedback">Real feedback welcome</a> — we’d love to hear what helped and what to improve.</p>
</div>
<div class="card"><h2>Questions students ask</h2>
<h3>Can I use it for free?</h3><p>Yes. The free plan is not a trial — it stays free.</p>
<h3>Will you show ads?</h3><p>No. We do not run ads on any plan.</p>
<h3>Can I cancel?</h3><p>Anytime. See the <a href="/refund">Refund Policy</a>.</p>
<h3>How do payments work?</h3><p>Checkout opens when enabled; email us for founding-member access. When enabled, payments are processed securely by Stripe and card data never touches StudyNest.</p>
<h3>Do you take card details?</h3><p>No. StudyNest does not collect or store card numbers. Stripe handles payment details when checkout is enabled.</p>
<h3>I'm a teacher or club — can I get a group plan?</h3><p>Yes. Email <a href="mailto:${CONTACT}?subject=StudyNest%20Study%20Circle">${CONTACT}</a> and we will set up a Study Circle for your group.</p>
</div>
`, {
  '@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
    ['Can I use StudyNest for free?', 'Yes. The free plan stays free and includes notes, homework, the library, videos, goals and badges.'],
    ['Does StudyNest show ads?', 'No. There are no ads on any plan.'],
    ['Can I cancel a paid plan?', 'Yes, at any time, with access until the end of the paid period.'],
    ['How do payments work?', 'Checkout opens when enabled; email us for founding-member access. When enabled, payments are processed securely by Stripe and card data never touches StudyNest.']
  ].map(x => ({ '@type': 'Question', name: x[0], acceptedAnswer: { '@type': 'Answer', text: x[1] } }))
});

const changelog = page('Changelog', 'StudyNest product updates and launch notes.', `
<h1>Changelog</h1><div class="updated">Product updates · Last updated ${DATE}</div>
<div class="card"><p class="lead">Clear notes about what shipped, what changed, and what still depends on deployment configuration.</p></div>
<h2>30 November 2026 — Launch batch</h2>
<div class="card">
  <ul>
    <li><b>Account sync:</b> Study data syncs across devices for signed-in accounts, with local/offline cache support.</li>
    <li><b>Payments:</b> Checkout and billing portal flows added for paid plans, with graceful fallback when payment keys are not configured.</li>
    <li><b>Password recovery:</b> Account recovery flow for users who need to reset access.</li>
    <li><b>Recorded terms consent:</b> Terms acceptance is recorded so account consent is auditable.</li>
    <li><b>Weekly digest + Web Push:</b> Optional weekly summary and browser push notification support.</li>
    <li><b>Spaced-repetition upgrades:</b> Improved review scheduling for better long-term retention.</li>
    <li><b>Syllabus tracker:</b> Track syllabus progress alongside study plans and goals.</li>
    <li><b>Shared class library + group goals:</b> Study Circle collaboration features for shared resources and goals.</li>
    <li><b>Storage meter:</b> Visibility into storage usage for uploaded content.</li>
    <li><b>Admin audit log + decline templates:</b> Better moderation traceability and faster review responses.</li>
    <li><b>Status/health:</b> Public status page and health endpoint for configuration visibility.</li>
    <li><b>Error monitoring/analytics hooks:</b> Optional hooks for monitoring and analytics when configured.</li>
  </ul>
</div>
<div class="card"><h2>What's next</h2>
<p>These are deployment steps, not app promises: verifying a Resend domain, configuring Stripe keys, generating VAPID keys for Web Push, and setting a Sentry DSN for error monitoring. StudyNest will only report those services as ready when their environment configuration is present and verified.</p>
</div>
`);

const status = page('Status', 'StudyNest service status and configuration health checks.', `
<h1>Status</h1><div class="updated">Live configuration checks · No secrets shown</div>
<div class="card"><p class="lead">This page checks public health signals from StudyNest. It shows whether key integrations are configured, not internal URLs, keys, or secret values.</p></div>
<div class="card">
  <div id="status-grid" class="status-grid" aria-live="polite">
    <div class="status-item"><div><div class="label">Checking status</div><div class="desc">Fetching public health information…</div></div><span class="pill wait">Checking</span></div>
  </div>
  <p id="status-note" class="note"></p>
</div>
<script>
(function(){
  var grid = document.getElementById('status-grid');
  var note = document.getElementById('status-note');
  var items = [
    {key:'email', label:'Email delivery', desc:'Transactional email provider configuration'},
    {key:'checkout', label:'Payments checkout', desc:'Stripe checkout/billing configuration'},
    {key:'push', label:'Web Push', desc:'VAPID/Web Push configuration'},
    {key:'supabase', label:'Supabase config', desc:'Public Supabase configuration presence'}
  ];
  function pill(ok){ return '<span class="pill ' + (ok ? 'ok' : 'bad') + '">' + (ok ? 'Ready' : 'Not configured') + '</span>'; }
  function render(map, unavailable){
    grid.innerHTML = items.map(function(item){
      var ok = !!(map && map[item.key]);
      var status = unavailable ? '<span class="pill wait">Unavailable</span>' : pill(ok);
      return '<div class="status-item"><div><div class="label">' + item.label + '</div><div class="desc">' + item.desc + '</div></div>' + status + '</div>';
    }).join('');
    note.textContent = unavailable ? 'Live check unavailable. The app may still work; configuration status could not be fetched right now.' : 'Status reflects public configuration checks from /api/health. Ready means configured; it does not expose secrets or internal endpoints.';
  }
  fetch('/api/health', {headers:{'Accept':'application/json'}}).then(function(r){
    if(!r.ok) throw new Error('health');
    return r.json();
  }).then(function(data){
    var map = {
      email: !!(data && (data.email || data.emailConfigured || data.resend || data.notify)),
      checkout: !!(data && (data.checkout || data.checkoutEnabled || data.stripe || data.payments)),
      push: !!(data && (data.push || data.pushConfigured || data.vapid)),
      supabase: !!(data && (data.supabase || data.supabaseConfigured || data.supabaseConfig))
    };
    render(map, false);
  }).catch(function(){ render(null, true); });
})();
</script>
`);

const files = { 'terms.html': terms, 'privacy.html': privacy, 'refund.html': refund, 'pricing.html': pricing, 'changelog.html': changelog, 'status.html': status };
for (const [name, html] of Object.entries(files)) {
  fs.writeFileSync(path.join(root, name), html, 'utf8');
  console.log('Wrote ' + name);
}
