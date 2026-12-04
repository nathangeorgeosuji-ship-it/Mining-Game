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
  const s = asObj(await redis.get('ddt:sess:' + sha(t)));
  return s && s.u ? String(s.u) : null;
}
module.exports = { redis, crypto, sha, ipOf, asObj, body, bearer, rateLimit, authUser };
