import { getRedis, type RedisClient } from "@/lib/codenames/redis";

export type RoomChangeEvent = { roomId: string; version: number };
export type RoomChangeListener = (event: RoomChangeEvent) => void;

const CHANNEL_PREFIX = "codenames:room:";
const CHANNEL_PATTERN = "codenames:room:*";

const listenersByRoom = new Map<string, Set<RoomChangeListener>>();
let subscriber: RedisClient | null = null;

function channelForRoom(roomId: string): string {
  return `${CHANNEL_PREFIX}${roomId}`;
}

function handlePmessage(
  _pattern: string,
  channel: string,
  message: string,
): void {
  if (!channel.startsWith(CHANNEL_PREFIX)) {
    return;
  }
  const roomId = channel.slice(CHANNEL_PREFIX.length);
  if (!roomId) {
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch (error) {
    console.error("Codenames Redis message parse error", error);
    return;
  }
  if (!parsed || typeof parsed !== "object") {
    return;
  }
  const payload = parsed as { roomId?: unknown; version?: unknown };
  if (
    payload.roomId !== roomId ||
    typeof payload.version !== "number" ||
    !Number.isFinite(payload.version)
  ) {
    return;
  }

  const listeners = listenersByRoom.get(roomId);
  if (!listeners || listeners.size === 0) {
    return;
  }
  const event: RoomChangeEvent = { roomId, version: payload.version };
  for (const listener of [...listeners]) {
    try {
      listener(event);
    } catch (error) {
      console.error("Codenames room listener error", error);
    }
  }
}

function ensureSubscriber(): void {
  if (subscriber !== null) {
    return;
  }
  const next = getRedis().duplicate();
  next.on("error", (error: unknown) => {
    console.error("Codenames Redis subscriber error", error);
  });
  next.on("pmessage", handlePmessage);
  subscriber = next;
  void next.psubscribe(CHANNEL_PATTERN).catch((error: unknown) => {
    console.error("Codenames Redis subscribe error", error);
  });
}

function cleanupSubscriber(): void {
  const current = subscriber;
  subscriber = null;
  if (!current) {
    return;
  }
  void current.punsubscribe(CHANNEL_PATTERN).catch((error: unknown) => {
    console.error("Codenames Redis unsubscribe error", error);
  });
  void current.quit().catch((error: unknown) => {
    console.error("Codenames Redis quit error", error);
  });
}

export async function publishRoomChanged(
  roomId: string,
  version: number,
): Promise<void> {
  const redis = getRedis();
  await redis.publish(
    channelForRoom(roomId),
    JSON.stringify({ roomId, version }),
  );
}

export function subscribeToRoom(
  roomId: string,
  listener: RoomChangeListener,
): () => void {
  let listeners = listenersByRoom.get(roomId);
  if (!listeners) {
    listeners = new Set();
    listenersByRoom.set(roomId, listeners);
  }
  listeners.add(listener);

  try {
    ensureSubscriber();
  } catch (error) {
    console.error("Codenames Redis subscriber unavailable", error);
  }

  let active = true;
  return () => {
    if (!active) {
      return;
    }
    active = false;
    const current = listenersByRoom.get(roomId);
    if (!current) {
      return;
    }
    current.delete(listener);
    if (current.size === 0) {
      listenersByRoom.delete(roomId);
    }
    if (listenersByRoom.size === 0) {
      cleanupSubscriber();
    }
  };
}
