const { redis, asObj, body, ipOf, rateLimit, authUser } = require('./_lib');

const LB = 'ddt:lb';        // sorted set: member = lower-cased username, score = depth * 1e12 + earned
const NAMES = 'ddt:names';  // hash: lower-cased username -> display name
const MAX_DEPTH = 1520;     // stage 1 (510 m) + stage 2 (1000 m) best depths, summed
const MAX_EARNED = 1e12 - 1;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const me = await authUser(req);
      const flat = await redis.zrange(LB, 0, 9, { rev: true, withScores: true });
      const ids = [], scores = [];
      for (let i = 0; i < flat.length; i += 2) { ids.push(String(flat[i])); scores.push(Number(flat[i + 1])); }
      const names = ids.length ? (await redis.hmget(NAMES, ...ids)) || {} : {};
      return res.status(200).json(ids.map((id, i) => ({
        n: String(names[id] || id), d: Math.floor(scores[i] / 1e12), e: scores[i] % 1e12, me: id === me,
      })));
    }
    if (req.method === 'POST') {
      const id = await authUser(req);
      if (!id) return res.status(401).json({ error: 'log in to post scores', deleted: !!req.deleted });
      if (!(await rateLimit('ddt:rl:ip:' + ipOf(req), 60, 60))) return res.status(429).json({ error: 'slow down' });
      const b = body(req);
      const depth = Math.floor(Number(b.depth)), earned = Math.floor(Number(b.earned));
      if (!(depth >= 1 && depth <= MAX_DEPTH) || !(earned >= 0)) return res.status(400).json({ error: 'bad score' });
      // after a leaderboard reset, a player only re-enters by beating their previous best
      if (depth <= (Number(await redis.hget('ddt:lbfloor', id)) || 0)) return res.status(200).json({ ok: true, skipped: true });
      if (!(await redis.set('ddt:rl:id:' + id, 1, { nx: true, ex: 3 }))) return res.status(429).json({ error: 'too fast' });
      const rec = asObj(await redis.get('ddt:user:' + id));
      const score = depth * 1e12 + Math.min(earned, MAX_EARNED);
      const prev = await redis.zscore(LB, id);
      if (prev === null || score > Number(prev)) await redis.zadd(LB, { score, member: id });
      await redis.hset(NAMES, { [id]: rec ? rec.name : id });
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
