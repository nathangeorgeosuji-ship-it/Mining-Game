const { redis, asObj, body, ipOf, rateLimit, authUser } = require('./_lib');

const CHAT_KEY = 'ddt:chat';     // sorted set: member = JSON message, score = timestamp
const MAX_MESSAGES = 200;
const MAX_MSG_LEN = 200;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    // GET /api/chat?since=<timestamp> - get messages newer than timestamp
    if (req.method === 'GET') {
      const since = parseInt(req.query.since || '0', 10);
      const now = Date.now();

      // Clean old messages (older than 24 hours)
      await redis.zremrangebyscore(CHAT_KEY, 0, now - 86400000);

      // Get recent messages
      const msgs = await redis.zrange(CHAT_KEY, -50, -1, { rev: false, withScores: true });
      const out = [];
      for (let i = 0; i < msgs.length; i += 2) {
        const ts = Number(msgs[i + 1]);
        if (ts > since) {
          try {
            out.push(JSON.parse(msgs[i]));
          } catch (e) {}
        }
      }
      return res.status(200).json({ messages: out, serverTime: now });
    }

    // POST /api/chat - send a message
    if (req.method === 'POST') {
      const user = await authUser(req);
      if (!user) return res.status(401).json({ error: 'log in to chat', deleted: !!req.deleted });

      // Rate limit: 30 messages per minute per user
      if (!(await rateLimit('ddt:rl:chat:' + user, 30, 60))) {
        return res.status(429).json({ error: 'slow down, chat cooldown' });
      }

      const b = body(req);
      const text = String(b.text || '').trim();
      if (!text) return res.status(400).json({ error: 'empty message' });
      if (text.length > MAX_MSG_LEN) return res.status(400).json({ error: 'message too long' });

      // Get display name
      const udata = asObj(await redis.get('ddt:user:' + user));
      const name = (udata && udata.name) || user;

      // Sanitize: strip HTML tags, limit length
      const clean = text.replace(/<[^>]*>/g, '').slice(0, MAX_MSG_LEN);

      const msg = {
        id: Date.now() + '-' + Math.random().toString(36).slice(2, 8),
        user: user,
        name: name,
        text: clean,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ts: Date.now(),
      };

      await redis.zadd(CHAT_KEY, { score: msg.ts, member: JSON.stringify(msg) });

      // Trim to max messages
      const count = await redis.zcard(CHAT_KEY);
      if (count > MAX_MESSAGES) {
        await redis.zremrangebyrank(CHAT_KEY, 0, count - MAX_MESSAGES - 1);
      }

      return res.status(200).json({ ok: true, message: msg });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
