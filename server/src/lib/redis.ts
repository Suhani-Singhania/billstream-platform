import Redis from 'ioredis';
import { config } from '../config';

// One shared connection for the whole app. Upstash URLs start with rediss:// (TLS) and work as-is.
export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 2 });
