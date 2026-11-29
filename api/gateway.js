// One Vercel Function for the launch APIs. Hobby projects allow only 12
// Functions per deployment, and every file in api/ becomes its own Function.
// vercel.json rewrites the public URLs below to ?route=<name>; the handlers
// themselves live in lib/ so they stay testable without creating extra Functions.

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

module.exports = async function handler(req, res) {
  const handler = routes[routeName(req)];
  if (!handler) return res.status(404).json({ ok: false, error: 'Unknown API route' });
  return handler(req, res);
};
