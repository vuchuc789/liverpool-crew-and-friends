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
    });
  }
  return client;
}
