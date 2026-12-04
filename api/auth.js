const { redis, crypto, sha, ipOf, asObj, body, bearer, rateLimit } = require('./_lib');

const scrypt = (p, s) => new Promise((res, rej) => crypto.scrypt(p, s, 32, (e, k) => (e ? rej(e) : res(k))));
const NAME = /^[A-Za-z0-9_]{3,12}$/;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method not allowed' });
  try {
    const b = body(req), action = String(b.action || '');
    if (action === 'logout') {
      const t = bearer(req);
      if (t) await redis.del('ddt:sess:' + sha(t));
      return res.status(200).json({ ok: true });
    }
    if (!(await rateLimit('ddt:rl:auth:' + ipOf(req), 20, 600)))
      return res.status(429).json({ error: 'Too many attempts, try again in a few minutes' });

    const name = String(b.username || '').trim(), pw = String(b.password || '');
    if (!NAME.test(name)) return res.status(400).json({ error: 'Username: 3-12 letters, numbers or _' });
    if (pw.length < 6 || pw.length > 64) return res.status(400).json({ error: 'Password must be 6-64 characters' });
    const lower = name.toLowerCase(), key = 'ddt:user:' + lower;
    let display = name;

    if (action === 'signup') {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = (await scrypt(pw, salt)).toString('hex');
      const ok = await redis.set(key, { name, salt, hash, created: Date.now() }, { nx: true });
      if (!ok) return res.status(409).json({ error: 'That username is taken' });
    } else if (action === 'login') {
      const fk = 'ddt:fail:' + lower;
      if ((Number(await redis.get(fk)) || 0) >= 8)
        return res.status(429).json({ error: 'Too many failed logins for this account, wait 15 minutes' });
      const u = asObj(await redis.get(key));
      const given = await scrypt(pw, u ? u.salt : '0'.repeat(32));
      if (!u || !crypto.timingSafeEqual(given, Buffer.from(u.hash, 'hex'))) {
        const n = await redis.incr(fk);
        if (n === 1) await redis.expire(fk, 900);
        return res.status(401).json({ error: 'Wrong username or password' });
      }
      await redis.del(fk);
      display = u.name;
    } else {
      return res.status(400).json({ error: 'bad action' });
    }

    const token = crypto.randomBytes(32).toString('hex');
    await redis.set('ddt:sess:' + sha(token), { u: lower }, { ex: 60 * 60 * 24 * 30 });
    return res.status(200).json({ token, name: display });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
