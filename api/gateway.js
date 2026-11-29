// One Vercel Function for the launch APIs. Hobby projects allow only 12
// Functions per deployment, and every file in api/ becomes its own Function.
// vercel.json rewrites the public URLs below to ?route=<name>; the handlers
// themselves live in lib/ so they stay testable without creating extra Functions.
//
// Body parsing is disabled here because Stripe signs the exact raw bytes of the
// webhook payload. JSON.stringify(req.body) can change whitespace/escaping and
// fail signature verification. Gateway reads the raw stream once, gives the
// untouched string to /api/stripe, and parses JSON for every other route.

const routes = {
  analytics: require('../lib/analytics'),
  checkout: require('../lib/checkout'),
  digest: require('../lib/digest'),
  health: require('../lib/health'),
  portal: require('../lib/portal'),
  'push-config': require('../lib/push-config'),
  'push-send': require('../lib/push-send'),
  'push-subscribe': require('../lib/push-subscribe'),
  stripe: require('../lib/stripe')
};

function routeName(req) {
  const q = req && req.query;
  if (q && q.route) return String(q.route);
  const url = String((req && req.url) || '');
  const match = /(?:^|\/)api\/([a-z-]+)/.exec(url);
  return match ? match[1] : '';
}

async function readRawBody(req) {
  if (!req) return '';
  if (req.body !== undefined) {
    if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
    if (typeof req.body === 'string') return req.body;
    return JSON.stringify(req.body);
  }
  if (typeof req[Symbol.asyncIterator] !== 'function') return '';
  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

module.exports = async function handler(req, res) {
  const name = routeName(req);
  const handler = routes[name];
  if (!handler) return res.status(404).json({ ok: false, error: 'Unknown API route' });

  if (req.body === undefined) {
    const raw = await readRawBody(req);
    if (name === 'stripe') {
      // Preserve the exact signed bytes for Stripe.
      req.body = raw;
    } else if (raw) {
      try { req.body = JSON.parse(raw); }
      catch (e) { req.body = raw; }
    }
  }
  return handler(req, res);
};

// Vercel/Next-style route config. CommonJS named export keeps this a single
// Function while telling the platform not to consume the request stream first.
module.exports.config = { api: { bodyParser: false } };
