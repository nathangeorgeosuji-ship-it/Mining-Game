const { Redis } = require('@upstash/redis');
const crypto = require('crypto');

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN,
});
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
const ipOf = (req) => String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
const asObj = (v) => { if (typeof v === 'string') { try { return JSON.parse(v); } catch (e) { return null; } } return v || null; };
const body = (req) => asObj(req.body) || {};
const bearer = (req) => { const m = /^Bearer ([a-f0-9]{64})$/.exec(String(req.headers.authorization || '')); return m ? m[1] : null; };

async function rateLimit(key, max, windowSec) {
  const n = await redis.incr(key);
  if (n === 1) await redis.expire(key, windowSec);
  return n <= max;
}
// Returns the lower-cased username for a valid session token, else null.
async function authUser(req) {
  const t = bearer(req);
  if (!t) return null;
  const sk = 'ddt:sess:' + sha(t);
  const s = asObj(await redis.get(sk));
  if (!s || !s.u) return null;
  const u = String(s.u);
  if (!(await redis.exists('ddt:user:' + u))) { await redis.del(sk); req.deleted = true; return null; }
  return u;
}
const CFG_KEY = 'ddt:cfg';
// Turns the stored live config into what clients see (expired boosts / announcements dropped, times as seconds left).
function cfgView(c) {
  const now = Date.now(); c = c || {};
  const out = { v: 1, luck: 1, mut: 1, inc: 1, lr: 0, mr: 0, ir: 0, ann: null, gift: null, t: now };
  for (const [k, rk] of [['luck', 'lr'], ['mut', 'mr'], ['inc', 'ir']]) {
    const b = c[k];
    if (b && b.v > 1 && (!b.until || b.until > now)) { out[k] = b.v; out[rk] = b.until ? Math.ceil((b.until - now) / 1000) : 0; }
  }
  const a = c.ann;
  if (a && a.text && (!a.until || a.until > now)) out.ann = { id: a.id, text: a.text, kind: a.kind, r: a.until ? Math.ceil((a.until - now) / 1000) : 0 };
  const g = c.gift;
  if (g && now - g.t < 86400000) out.gift = { id: g.id, to: g.to, amount: g.amount, note: g.note || '' };
  return out;
}
module.exports = { CFG_KEY, cfgView, redis, crypto, sha, ipOf, asObj, body, bearer, rateLimit, authUser };
