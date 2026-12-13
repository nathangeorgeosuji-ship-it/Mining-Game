const { redis, asObj, body, rateLimit, authUser, CFG_KEY, cfgView } = require('./_lib');

// GET  /api/config  -> live announcement + global luck / mutation / income boosts (public, polled by every client)
// POST /api/config  {action:'claim', id} -> claim the current admin gift once per account
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json(cfgView(asObj(await redis.get(CFG_KEY))));
    if (req.method === 'POST') {
      const u = await authUser(req);
      if (!u) return res.status(401).json({ error: 'not signed in', deleted: !!req.deleted });
      if (!(await rateLimit('ddt:rl:gift:' + u, 20, 60))) return res.status(429).json({ error: 'slow down' });
      const b = body(req);
      if (b.action !== 'claim') return res.status(400).json({ error: 'bad action' });
      const c = asObj(await redis.get(CFG_KEY)), g = c && c.gift;
      if (!g || String(b.id) !== String(g.id) || Date.now() - g.t >= 86400000) return res.status(200).json({ ok: true, amount: 0 });
      if (g.to !== 'all' && g.to !== u) return res.status(200).json({ ok: true, amount: 0 });
      const first = await redis.sadd('ddt:gc:' + g.id, u);
      await redis.expire('ddt:gc:' + g.id, 172800);
      if (!first) return res.status(200).json({ ok: true, amount: 0, already: true });
      return res.status(200).json({ ok: true, amount: g.amount, note: g.note || '' });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
