const { redis, asObj, body, rateLimit, authUser } = require('./_lib');

const CHAT_KEY = 'ddt:chat';
const MAX_MESSAGES = 200;
const MAX_MSG_LEN = 200;

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const sinceValue = Number.parseInt((req.query && req.query.since) || '0', 10);
      const since = Number.isFinite(sinceValue) ? sinceValue : 0;
      const now = Date.now();

      // Keep the chat history bounded to the last day and 200 messages.
      await redis.zremrangebyscore(CHAT_KEY, 0, now - 86400000);
      // Read the full bounded set, then filter by timestamp. Fetching only the
      // newest 50 first can skip messages when more than 50 arrive between polls.
      const stored = await redis.zrange(CHAT_KEY, 0, -1);
      const messages = [];
      for (const value of stored || []) {
        try {
          const msg = typeof value === 'string' ? JSON.parse(value) : asObj(value);
          if (msg && Number(msg.ts) > since) messages.push(msg);
        } catch (_) {
          // Ignore malformed legacy entries rather than failing the whole chat.
        }
      }
      messages.sort((a, b) => Number(a.ts) - Number(b.ts));
      return res.status(200).json({ messages, serverTime: now });
    }

    if (req.method === 'POST') {
      const user = await authUser(req);
      if (!user) return res.status(401).json({ error: 'Log in to chat', deleted: !!req.deleted });

      if (!(await rateLimit('ddt:rl:chat:' + user, 30, 60))) {
        return res.status(429).json({ error: 'Chat cooldown. Please wait a moment.' });
      }

      const b = body(req);
      const text = String(b.text || '').trim();
      if (!text) return res.status(400).json({ error: 'Message cannot be empty' });
      if (text.length > MAX_MSG_LEN) return res.status(400).json({ error: 'Message is too long' });

      const udata = asObj(await redis.get('ddt:user:' + user));
      const name = (udata && udata.name) || user;
      const clean = text.replace(/<[^>]*>/g, '').trim().slice(0, MAX_MSG_LEN);
      if (!clean) return res.status(400).json({ error: 'Message cannot be empty' });

      const ts = Date.now();
      const msg = {
        id: ts + '-' + Math.random().toString(36).slice(2, 8),
        user,
        name,
        text: clean,
        time: new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        ts,
      };

      await redis.zadd(CHAT_KEY, { score: ts, member: JSON.stringify(msg) });
      const count = await redis.zcard(CHAT_KEY);
      if (count > MAX_MESSAGES) await redis.zremrangebyrank(CHAT_KEY, 0, count - MAX_MESSAGES - 1);

      return res.status(200).json({ ok: true, message: msg });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (error) {
    console.error('Chat API error:', error);
    return res.status(500).json({ error: 'Chat service error. Check the Redis connection and server logs.' });
  }
};
