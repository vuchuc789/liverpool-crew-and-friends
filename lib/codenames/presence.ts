import { getRedis } from "@/lib/codenames/redis";

export const PRESENCE_TTL_MS = 30_000;

function presenceKey(roomId: string): string {
  return `codenames:presence:${roomId}`;
}

function metaKey(roomId: string): string {
  return `codenames:presence:${roomId}:meta`;
}

async function pruneStale(roomId: string, now: number): Promise<void> {
  const redis = getRedis();
  const staleCutoff = now - PRESENCE_TTL_MS;
  const staleIds = await redis.zrangebyscore(
    presenceKey(roomId),
    "-inf",
    staleCutoff,
  );
  if (staleIds.length === 0) {
    return;
  }
  await redis.zrem(presenceKey(roomId), ...staleIds);
  await redis.hdel(metaKey(roomId), ...staleIds);
}

export async function registerConnection(
  roomId: string,
  userId: string,
  connectionId: string,
): Promise<void> {
  try {
    const redis = getRedis();
    const now = Date.now();
    await pruneStale(roomId, now);
    await redis.zadd(presenceKey(roomId), now, connectionId);
    await redis.hset(metaKey(roomId), connectionId, userId);
    await redis.pexpire(presenceKey(roomId), PRESENCE_TTL_MS);
    await redis.pexpire(metaKey(roomId), PRESENCE_TTL_MS);
  } catch (error) {
    console.error("Codenames presence register failed", error);
  }
}

export async function touchConnection(
  roomId: string,
  connectionId: string,
): Promise<void> {
  try {
    const redis = getRedis();
    const key = presenceKey(roomId);
    const meta = metaKey(roomId);
    const exists =
      (await redis.zscore(key, connectionId)) !== null &&
      (await redis.hmget(meta, connectionId))[0] != null;
    if (!exists) {
      return;
    }
    const now = Date.now();
    await pruneStale(roomId, now);
    const stillExists = (await redis.zscore(key, connectionId)) !== null;
    if (!stillExists) {
      return;
    }
    await redis.zadd(key, now, connectionId);
    await redis.pexpire(key, PRESENCE_TTL_MS);
    await redis.pexpire(meta, PRESENCE_TTL_MS);
  } catch (error) {
    console.error("Codenames presence touch failed", error);
  }
}

export async function unregisterConnection(
  roomId: string,
  connectionId: string,
): Promise<void> {
  try {
    const redis = getRedis();
    await redis.zrem(presenceKey(roomId), connectionId);
    await redis.hdel(metaKey(roomId), connectionId);
  } catch (error) {
    console.error("Codenames presence unregister failed", error);
  }
}

export async function getOnlineUserIds(roomId: string): Promise<Set<string>> {
  try {
    const redis = getRedis();
    const now = Date.now();
    await pruneStale(roomId, now);
    const cutoff = now - PRESENCE_TTL_MS;
    const freshIds = await redis.zrangebyscore(
      presenceKey(roomId),
      cutoff + 1,
      "+inf",
    );
    if (freshIds.length === 0) {
      return new Set();
    }
    const userIds = await redis.hmget(metaKey(roomId), ...freshIds);
    const online = new Set<string>();
    for (const userId of userIds) {
      if (userId) {
        online.add(userId);
      }
    }
    return online;
  } catch (error) {
    console.error("Codenames presence read failed", error);
    return new Set();
  }
}
