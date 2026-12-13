const { redis, asObj, body, rateLimit, authUser } = require('./_lib');

const num = (v, max) => { v = Number(v); return Number.isFinite(v) && v >= 0 ? Math.min(v, max) : 0; };
const group = (o) => {
  const out = {}; let n = 0;
  if (o && typeof o === 'object') for (const k of Object.keys(o)) { if (/^[A-Za-z]{1,16}$/.test(k) && n++ < 24) out[k] = num(o[k], 1e6); }
  return out;
};
function clean(s) {
  if (!s || typeof s !== 'object') return null;
  return { money: num(s.money, 1e300), best: Math.floor(num(s.best, 520)), earned: num(s.earned, 1e300),
           cheat: s.cheat ? 1 : 0, best2: Math.floor(num(s.best2, 1020)), s2: s.s2 ? 1 : 0, stage: s.s2 && s.stage === 2 ? 2 : 1,
           drill: Math.min(3, Math.floor(num(s.drill, 3))), up: group(s.up), wk: group(s.wk), mut: group(s.mut), seen: Math.floor(num(s.seen, 4e12)), t: Date.now() };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const u = await authUser(req);
    if (!u) return res.status(401).json({ error: 'not signed in', deleted: !!req.deleted });
    const key = 'ddt:save:' + u;
    const ep = Number(await redis.get('ddt:ep:' + u)) || 0; // bumped when an admin resets this player

    if (req.method === 'GET') {
      const rec = asObj(await redis.get('ddt:user:' + u));
      return res.status(200).json({ save: asObj(await redis.get(key)), name: rec ? rec.name : u, ep });
    }
    if (req.method === 'PUT') {
      if (!(await rateLimit('ddt:rl:save:' + u, 60, 60))) return res.status(429).json({ error: 'slow down' });
      const b = body(req), s = clean(b.save);
      if (!s) return res.status(400).json({ error: 'bad save' });
      if (b.ep !== undefined && b.ep !== null && b.ep !== '' && Number(b.ep) !== ep) return res.status(409).json({ ok: false, reset: true, ep });
      const cur = asObj(await redis.get(key));
      // Never let an older device overwrite newer progress (unless an explicit reset).
      if (!b.force && cur && s.earned < (Number(cur.earned) || 0)) return res.status(409).json({ ok: false, save: cur });
      await redis.set(key, s);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
