const { redis, crypto, ipOf, asObj, body, CFG_KEY, cfgView } = require('./_lib');

const LB = 'ddt:lb', NAMES = 'ddt:names', FLOOR = 'ddt:lbfloor';
const h = (s) => crypto.createHash('sha256').update(String(s)).digest();

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  try {
    const expected = process.env.ADMIN_KEY;
    if (!expected) return res.status(503).json({ error: 'ADMIN_KEY is not set on the server (add it in Vercel and redeploy)' });
    const failKey = 'ddt:rl:admin:' + ipOf(req);
    if ((Number(await redis.get(failKey)) || 0) >= 10) return res.status(429).json({ error: 'Too many wrong keys, try again in 10 minutes' });
    if (!crypto.timingSafeEqual(h(req.headers['x-admin-key'] || ''), h(expected))) {
      if ((await redis.incr(failKey)) === 1) await redis.expire(failKey, 600);
      return res.status(401).json({ error: 'Wrong admin key' });
    }

    const b = body(req), action = String(b.action || '');
    const user = String(b.username || '').toLowerCase();
    const needUser = () => /^[a-z0-9_]{3,12}$/.test(user);

    // ---- Admin Abuse: live events that every connected player picks up within ~10 s ----
    if (['cfg_get', 'announce', 'clear_ann', 'boost', 'reset_boost', 'gift'].includes(action)) {
      const cfg = asObj(await redis.get(CFG_KEY)) || {}, now = Date.now();
      const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Number(v) : lo));
      const until = (m) => { m = clamp(m, 0, 43200); return m ? now + m * 60000 : 0; };
      if (action === 'announce') {
        const text = String(b.text || '').trim().slice(0, 220);
        if (!text) return res.status(400).json({ error: 'Write a message first' });
        const kind = ['info', 'event', 'warn'].includes(b.kind) ? b.kind : 'info';
        cfg.ann = { id: now.toString(36) + crypto.randomBytes(3).toString('hex'), text, kind, until: until(b.minutes) };
      } else if (action === 'clear_ann') {
        delete cfg.ann;
      } else if (action === 'boost') {
        const u = until(b.minutes);
        for (const k of ['luck', 'mut', 'inc']) {
          if (b[k] === undefined || b[k] === null || b[k] === '') continue;
          const v = clamp(b[k], 1, 1000);
          if (v > 1) cfg[k] = { v, until: u }; else delete cfg[k];
        }
      } else if (action === 'reset_boost') {
        delete cfg.luck; delete cfg.mut; delete cfg.inc;
      } else if (action === 'gift') {
        const amount = Math.floor(clamp(b.amount, 0, 1e15)), to = String(b.to || 'all').toLowerCase().trim() || 'all';
        if (amount < 1) return res.status(400).json({ error: 'Enter an amount' });
        if (to !== 'all' && !/^[a-z0-9_]{3,12}$/.test(to)) return res.status(400).json({ error: 'bad player name' });
        cfg.gift = { id: now.toString(36) + crypto.randomBytes(3).toString('hex'), to, amount, note: String(b.note || '').slice(0, 60), t: now };
      }
      if (action !== 'cfg_get') await redis.set(CFG_KEY, cfg);
      return res.status(200).json({ ok: true, cfg: cfgView(cfg) });
    }

    if (action === 'list') {
      let cursor = '0'; const keys = [];
      for (let i = 0; i < 30; i++) {
        const [c, ks] = await redis.scan(cursor, { match: 'ddt:user:*', count: 200 });
        keys.push(...ks); cursor = String(c);
        if (cursor === '0') break;
      }
      const ids = keys.map((k) => k.slice('ddt:user:'.length)).slice(0, 300);
      const recs = ids.length ? await redis.mget(...ids.map((i) => 'ddt:user:' + i)) : [];
      const saves = ids.length ? await redis.mget(...ids.map((i) => 'ddt:save:' + i)) : [];
      const flat = await redis.zrange(LB, 0, -1, { withScores: true });
      const onBoard = new Set(); for (let i = 0; i < flat.length; i += 2) onBoard.add(String(flat[i]));
      const users = ids.map((id, i) => {
        const r = asObj(recs[i]) || {}, s = asObj(saves[i]) || {};
        return { u: id, n: r.name || id, created: r.created || 0, earned: Math.floor(Number(s.earned) || 0),
                 depth: (Number(s.best) || 0) + (Number(s.best2) || 0), stage2: s.s2 ? 1 : 0, cheat: s.cheat ? 1 : 0, board: onBoard.has(id) ? 1 : 0 };
      }).sort((a, c) => c.earned - a.earned);
      return res.status(200).json({ users });
    }
    if (action === 'delete_user' || action === 'reset_stats') {
      if (!needUser()) return res.status(400).json({ error: 'bad username' });
      await redis.zrem(LB, user); await redis.hdel(NAMES, user); await redis.hdel(FLOOR, user);
      if (action === 'delete_user') {
        await redis.del('ddt:user:' + user, 'ddt:save:' + user, 'ddt:ep:' + user, 'ddt:fail:' + user, 'ddt:rl:id:' + user, 'ddt:rl:save:' + user);
      } else {
        await redis.del('ddt:save:' + user);
        await redis.incr('ddt:ep:' + user); // the player's own device wipes its local progress on next sync
      }
      return res.status(200).json({ ok: true });
    }
    if (action === 'reset_lb') {
      const flat = await redis.zrange(LB, 0, -1, { withScores: true });
      const floors = {};
      for (let i = 0; i < flat.length; i += 2) floors[String(flat[i])] = Math.floor(Number(flat[i + 1]) / 1e12);
      if (Object.keys(floors).length) await redis.hset(FLOOR, floors);
      await redis.del(LB, NAMES);
      return res.status(200).json({ ok: true, cleared: flat.length / 2 });
    }
    return res.status(400).json({ error: 'bad action' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
