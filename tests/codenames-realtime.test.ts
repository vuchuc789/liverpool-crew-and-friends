import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Handler = (...args: unknown[]) => void;

const fakeRedis = vi.hoisted(() => {
  class FakeRedis {
    url: string | undefined;
    handlers = new Map<string, Handler[]>();
    zsets = new Map<string, Map<string, number>>();
    hashes = new Map<string, Map<string, string>>();
    ttls = new Map<string, number>();
    published: Array<{ channel: string; message: string }> = [];
    patterns = new Set<string>();
    psubscribed: string[] = [];
    punsubscribed: string[] = [];
    quitCalled = false;
    duplicateOf: string | undefined;
    duplicateInstances: FakeRedis[] = [];

    constructor(url?: string) {
      this.url = url;
    }

    on(event: string, handler: Handler) {
      const existing = this.handlers.get(event) ?? [];
      existing.push(handler);
      this.handlers.set(event, existing);
      return this;
    }

    emit(event: string, ...args: unknown[]) {
      for (const handler of [...(this.handlers.get(event) ?? [])]) {
        handler(...args);
      }
    }

    zset(key: string) {
      let set = this.zsets.get(key);
      if (!set) {
        set = new Map();
        this.zsets.set(key, set);
      }
      return set;
    }

    async zadd(key: string, score: number, member: string) {
      this.zset(key).set(member, Number(score));
      return 1;
    }

    async zrem(key: string, ...members: string[]) {
      const set = this.zset(key);
      let removed = 0;
      for (const member of members) {
        if (set.delete(member)) removed += 1;
      }
      return removed;
    }

    async zscore(key: string, member: string) {
      const value = this.zset(key).get(member);
      return value === undefined ? null : String(value);
    }

    async zrangebyscore(key: string, min: string | number, max: string | number) {
      const parse = (value: string | number, fallback: number) => {
        if (value === "-inf") return Number.NEGATIVE_INFINITY;
        if (value === "+inf") return Number.POSITIVE_INFINITY;
        const text = String(value);
        if (text.startsWith("(")) return Number(text.slice(1)) + 0.5;
        const parsed = Number(text);
        return Number.isNaN(parsed) ? fallback : parsed;
      };
      const minValue = parse(min, Number.NEGATIVE_INFINITY);
      const maxValue = parse(max, Number.POSITIVE_INFINITY);
      return [...this.zset(key).entries()]
        .filter(([, score]) => score >= minValue && score <= maxValue)
        .sort((a, b) => a[1] - b[1])
        .map(([member]) => member);
    }

    hash(key: string) {
      let map = this.hashes.get(key);
      if (!map) {
        map = new Map();
        this.hashes.set(key, map);
      }
      return map;
    }

    async hset(key: string, field: string, value: string) {
      const created = !this.hash(key).has(field);
      this.hash(key).set(field, value);
      return created ? 1 : 0;
    }

    async hmget(key: string, ...fields: string[]) {
      return fields.map((field) => this.hash(key).get(field) ?? null);
    }

    async hdel(key: string, ...fields: string[]) {
      let removed = 0;
      for (const field of fields) {
        if (this.hash(key).delete(field)) removed += 1;
      }
      return removed;
    }

    async pexpire(key: string, ms: number) {
      this.ttls.set(key, ms);
      return 1;
    }

    async publish(channel: string, message: string) {
      this.published.push({ channel, message });
      return 1;
    }

    duplicate() {
      const next = new FakeRedis(this.url);
      next.duplicateOf = this.url;
      this.duplicateInstances.push(next);
      return next;
    }

    async psubscribe(pattern: string) {
      this.patterns.add(pattern);
      this.psubscribed.push(pattern);
      return 1;
    }

    async punsubscribe(pattern: string) {
      this.patterns.delete(pattern);
      this.punsubscribed.push(pattern);
      return 1;
    }

    async quit() {
      this.quitCalled = true;
      return "OK";
    }
  }

  const instances: FakeRedis[] = [];
  const created: FakeRedis[] = [];

  return {
    FakeRedis,
    instances,
    created,
    reset() {
      instances.length = 0;
      created.length = 0;
    },
  };
});

vi.mock("ioredis", () => ({
  Redis: class extends fakeRedis.FakeRedis {
    constructor(url?: string) {
      super(url);
      fakeRedis.instances.push(this);
      fakeRedis.created.push(this);
    }
  },
}));

const originalRedisUrl = process.env.REDIS_URL;

beforeEach(() => {
  vi.resetModules();
  fakeRedis.reset();
  delete process.env.REDIS_URL;
});

afterEach(() => {
  vi.useRealTimers();
  if (originalRedisUrl === undefined) {
    delete process.env.REDIS_URL;
  } else {
    process.env.REDIS_URL = originalRedisUrl;
  }
});

describe("redis client", () => {
  it("is lazy: importing without REDIS_URL does not throw and calling getRedis does", async () => {
    const mod = await import("@/lib/codenames/redis");
    expect(() => mod.getRedis()).toThrow(/REDIS_URL/);
    expect(fakeRedis.created).toHaveLength(0);
  });

  it("reads REDIS_URL and caches a singleton client", async () => {
    process.env.REDIS_URL = "redis://localhost:6379";
    const mod = await import("@/lib/codenames/redis");
    const first = mod.getRedis();
    const second = mod.getRedis();
    expect(first).toBe(second);
    expect(fakeRedis.created).toHaveLength(1);
    expect((first as unknown as InstanceType<typeof fakeRedis.FakeRedis>).url).toBe(
      "redis://localhost:6379",
    );
  });
});

describe("presence", () => {
  beforeEach(() => {
    process.env.REDIS_URL = "redis://localhost:6379";
  });

  it("registers connections, returns distinct online users, and unregisters", async () => {
    const presence = await import("@/lib/codenames/presence");

    await presence.registerConnection("room-1", "u1", "c1");
    await presence.registerConnection("room-1", "u2", "c2");
    await presence.registerConnection("room-1", "u1", "c3");
    await presence.registerConnection("room-2", "u3", "c9");

    const onlineRoom1 = await presence.getOnlineUserIds("room-1");
    expect([...onlineRoom1].sort()).toEqual(["u1", "u2"]);
    expect([...(await presence.getOnlineUserIds("room-2"))]).toEqual(["u3"]);

    await presence.unregisterConnection("room-1", "c1");
    expect([...(await presence.getOnlineUserIds("room-1"))].sort()).toEqual([
      "u1",
      "u2",
    ]);
    await presence.unregisterConnection("room-1", "c3");
    expect([...((await presence.getOnlineUserIds("room-1")))]).toEqual(["u2"]);
  });

  it("touches connections and prunes stale entries by TTL", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00.000Z"));
    const presence = await import("@/lib/codenames/presence");

    await presence.registerConnection("room-1", "u1", "c1");
    await presence.registerConnection("room-1", "u2", "c2");

    vi.advanceTimersByTime(20_000);
    await presence.touchConnection("room-1", "c1");

    vi.advanceTimersByTime(15_000);
    expect([...(await presence.getOnlineUserIds("room-1"))]).toEqual(["u1"]);

    // Pruned stale metadata is not resurrected by touch.
    await presence.touchConnection("room-1", "c2");
    expect([...(await presence.getOnlineUserIds("room-1"))]).toEqual(["u1"]);
  });

  it("degrades to an empty online set and no-op writes when Redis is unconfigured", async () => {
    delete process.env.REDIS_URL;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const presence = await import("@/lib/codenames/presence");

    await expect(presence.getOnlineUserIds("room-1")).resolves.toEqual(
      new Set(),
    );
    await expect(
      presence.registerConnection("room-1", "u1", "c1"),
    ).resolves.toBeUndefined();
    await expect(
      presence.touchConnection("room-1", "c1"),
    ).resolves.toBeUndefined();
    await expect(
      presence.unregisterConnection("room-1", "c1"),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("degrades when Redis commands fail", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const redisMod = await import("@/lib/codenames/redis");
    const client = redisMod.getRedis();
    const failing = async () => {
      throw new Error("redis unavailable");
    };
    client.zrangebyscore = failing as never;
    client.zrem = failing as never;
    client.zscore = failing as never;
    const presence = await import("@/lib/codenames/presence");

    await expect(presence.getOnlineUserIds("room-1")).resolves.toEqual(
      new Set(),
    );
    await expect(
      presence.registerConnection("room-1", "u1", "c1"),
    ).resolves.toBeUndefined();
    await expect(
      presence.touchConnection("room-1", "c1"),
    ).resolves.toBeUndefined();
    await expect(
      presence.unregisterConnection("room-1", "c1"),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});

describe("pub/sub", () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    process.env.REDIS_URL = "redis://localhost:6379";
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("publishes room events as JSON on the room channel", async () => {
    const realtime = await import("@/lib/codenames/realtime");
    await realtime.publishRoomChanged("room-1", 4);

    const [client] = fakeRedis.created;
    expect(client.published).toHaveLength(1);
    expect(client.published[0].channel).toBe("codenames:room:room-1");
    expect(JSON.parse(client.published[0].message)).toEqual({
      roomId: "room-1",
      version: 4,
    });
  });

  it("subscribes once per instance, dispatches to listeners, and cleans up", async () => {
    const realtime = await import("@/lib/codenames/realtime");
    const l1 = vi.fn();
    const l2 = vi.fn();
    const l3 = vi.fn();

    const unsub1 = realtime.subscribeToRoom("room-1", l1);
    const unsub2 = realtime.subscribeToRoom("room-2", l2);
    const unsub3 = realtime.subscribeToRoom("room-1", l3);

    const [client] = fakeRedis.created;
    const subscriber = client.duplicateInstances[0];
    expect(client.duplicateInstances).toHaveLength(1);
    expect(subscriber.psubscribed).toEqual(["codenames:room:*"]);
    expect(subscriber.patterns.has("codenames:room:*")).toBe(true);

    subscriber.emit(
      "pmessage",
      "codenames:room:*",
      "codenames:room:room-1",
      JSON.stringify({ roomId: "room-1", version: 2 }),
    );
    expect(l1).toHaveBeenCalledWith({ roomId: "room-1", version: 2 });
    expect(l3).toHaveBeenCalledWith({ roomId: "room-1", version: 2 });
    expect(l2).not.toHaveBeenCalled();

    // Malformed payloads are ignored.
    subscriber.emit(
      "pmessage",
      "codenames:room:*",
      "codenames:room:room-1",
      "not-json",
    );
    expect(l1).toHaveBeenCalledTimes(1);

    // Error events are handled and do not throw.
    expect(() => subscriber.emit("error", new Error("boom"))).not.toThrow();

    unsub1();
    subscriber.emit(
      "pmessage",
      "codenames:room:*",
      "codenames:room:room-1",
      JSON.stringify({ roomId: "room-1", version: 3 }),
    );
    expect(l1).toHaveBeenCalledTimes(1);
    expect(l3).toHaveBeenCalledTimes(2);
    expect(subscriber.quitCalled).toBe(false);

    unsub2();
    unsub3();
    expect(subscriber.punsubscribed).toEqual(["codenames:room:*"]);
    expect(subscriber.quitCalled).toBe(true);
  });
});
