import { Redis } from "ioredis";

export type RedisClient = Redis;

let client: RedisClient | null = null;

export function getRedis(): RedisClient {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    throw new Error("REDIS_URL is not configured");
  }
  if (client === null) {
    client = new Redis(url, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2_000,
      commandTimeout: 2_000,
      retryStrategy(times: number) {
        if (times > 3) {
          return null;
        }
        return Math.min(times * 200, 1_000);
      },
    });
  }
  return client;
}
