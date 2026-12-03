const { Redis } = require('@upstash/redis');

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});

const LB = 'ddt:lb';        // sorted set: member = player id, score = depth * 1e12 + earned
const NAMES = 'ddt:names';  // hash: player id -> display name
const MAX_DEPTH = 520;      // world is 170 rows * 3 m = 510 m
const MAX_EARNED = 1e12 - 1;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const me = String(req.query.id || '');
      const flat = await redis.zrange(LB, 0, 9, { rev: true, withScores: true });
      const ids = [], scores = [];
      for (let i = 0; i < flat.length; i += 2) { ids.push(String(flat[i])); scores.push(Number(flat[i + 1])); }
      const names = ids.length ? (await redis.hmget(NAMES, ...ids)) || {} : {};
      const rows = ids.map((id, i) => ({
        n: String(names[id] || 'Driller'),
        d: Math.floor(scores[i] / 1e12),
        e: scores[i] % 1e12,
        me: id === me,
      }));
      return res.status(200).json(rows);
    }

    if (req.method === 'POST') {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
      const ipKey = 'ddt:rl:ip:' + ip;
      const hits = await redis.incr(ipKey);
      if (hits === 1) await redis.expire(ipKey, 60);
      if (hits > 60) return res.status(429).json({ error: 'slow down' });

      const b = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
      const id = String(b.id || '');
      const name = String(b.name || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
      const depth = Math.floor(Number(b.depth));
      const earned = Math.floor(Number(b.earned));
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id) || !name) return res.status(400).json({ error: 'bad id or name' });
      if (!(depth >= 1 && depth <= MAX_DEPTH) || !(earned >= 0)) return res.status(400).json({ error: 'bad score' });

      const ok = await redis.set('ddt:rl:id:' + id, 1, { nx: true, ex: 3 });
      if (!ok) return res.status(429).json({ error: 'too fast' });

      const score = depth * 1e12 + Math.min(earned, MAX_EARNED);
      const prev = await redis.zscore(LB, id);
      if (prev === null || score > Number(prev)) await redis.zadd(LB, { score, member: id });
      await redis.hset(NAMES, { [id]: name });
      return res.status(200).json({ ok: true });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
