import { redis } from '../lib/redis';
import { config } from '../config';

// Token-bucket rate limiter stored in Redis.
//
// The Spring version read the bucket, did the maths in Java, then wrote it back - two separate
// Redis calls, so two simultaneous requests could both read "1 token left" and both get through
// (a race condition). Here the whole read-refill-consume step runs as ONE Lua script, which Redis
// executes atomically, so that race is impossible. The bucket format (hash with `tokens` and
// `lastRefillTime` in seconds) is unchanged, so existing buckets keep working after the switch.
const TOKEN_BUCKET_LUA = `
local key       = KEYS[1]
local capacity  = tonumber(ARGV[1])
local perMinute = tonumber(ARGV[2])
local now       = tonumber(ARGV[3])

local data   = redis.call('HMGET', key, 'tokens', 'lastRefillTime')
local tokens = tonumber(data[1])
local last   = tonumber(data[2])

if tokens == nil then
  tokens = capacity
  last = now
else
  local toAdd = math.floor(((now - last) * perMinute) / 60)
  if toAdd > 0 then
    tokens = math.min(capacity, tokens + toAdd)
    last = now
  end
end

if tokens >= 1 then
  tokens = tokens - 1
  redis.call('HSET', key, 'tokens', tostring(tokens), 'lastRefillTime', tostring(last))
  redis.call('EXPIRE', key, 3600)
  return 1
end
return 0
`;

async function isAllowed(key: string, capacity: number, perMinute: number): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  const result = await redis.eval(TOKEN_BUCKET_LUA, 1, key, capacity, perMinute, now);
  return result === 1;
}

/** 100 requests/minute per API key for gateway traffic. */
export function isGatewayRequestAllowed(apiKey: string): Promise<boolean> {
  return isAllowed(`ratelimit:${apiKey}`, config.gatewayLimitPerMin, config.gatewayLimitPerMin);
}

/** 10 login attempts/minute per username, to slow down brute-force attempts. */
export function isLoginAttemptAllowed(username: string): Promise<boolean> {
  return isAllowed(`ratelimit:login:${username}`, config.loginLimitPerMin, config.loginLimitPerMin);
}
