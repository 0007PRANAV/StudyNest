// Live launch smoke check. Checks every public page and readiness API against
// a deployed StudyNest, then exits non-zero if anything is missing.
// Usage: node scripts/live-smoke.mjs [https://study-nest-ashen.vercel.app]

const base = (process.argv[2] || process.env.STUDYNEST_URL || 'https://study-nest-ashen.vercel.app').replace(/\/+$/, '');
const pages = ['/', '/pdfs', '/pricing', '/changelog', '/status', '/terms', '/privacy', '/refund', '/admin', '/favicon.ico', '/sitemap.xml', '/robots.txt'];
const apis = ['/api/health', '/api/email-status', '/api/push-config'];

const results = [];
for (const path of [...pages, ...apis]) {
  try {
    const r = await fetch(base + path, { redirect: 'follow' });
    const text = await r.text();
    results.push({ path, status: r.status, bytes: text.length });
    if (path === '/api/health') console.log('health      ', text.trim());
    if (path === '/api/email-status') console.log('email status', text.trim());
  } catch (e) {
    results.push({ path, status: 'ERROR', bytes: 0 });
  }
}
console.table(results);

const failed = results.filter(r => r.status !== 200);
if (failed.length) {
  console.error('FAILED:', failed.map(r => r.path + ' (' + r.status + ')').join(', '));
  process.exit(1);
}
console.log('All public endpoints responded 200.');
