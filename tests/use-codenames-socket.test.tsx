// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomSnapshot } from "@/lib/codenames/types";

type Listener = (event: unknown) => void;

class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  url: string;
  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  closed = false;
  listeners = new Map<string, Listener[]>();

  constructor(url: string) {
    this.url = url;
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: string, listener: Listener) {
    const existing = this.listeners.get(type) ?? [];
    existing.push(listener);
    this.listeners.set(type, existing);
  }

  send(data: string) {
    if (this.readyState !== FakeWebSocket.OPEN) {
      throw new Error("socket is not open");
    }
    this.sent.push(data);
  }

  close() {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.readyState = FakeWebSocket.CLOSED;
    this.emit("close", {});
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.emit("open", {});
  }

  serverMessage(frame: unknown) {
    this.emit("message", { data: JSON.stringify(frame) });
  }

  serverError(message: string, code = "BAD_REQUEST") {
    this.serverMessage({ type: "error", code, message });
  }

  private emit(type: string, event: unknown) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }
}

function snapshot(version: number): RoomSnapshot {
  return {
    roomId: "room-1",
    status: "waiting",
    version,
    players: [],
    you: {
      userId: "u1",
      team: null,
      isSpymaster: false,
      isReady: false,
      agreed: false,
    },
    onlineUserIds: [],
    game: null,
  };
}

const { useCodenamesSocket } = await import(
  "@/app/games/codenames/[roomId]/use-codenames-socket"
);

beforeEach(() => {
  vi.useFakeTimers();
  FakeWebSocket.instances = [];
  vi.stubGlobal("WebSocket", FakeWebSocket);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useCodenamesSocket", () => {
  it("opens the room socket url and exposes the initial snapshot", () => {
    const initial = snapshot(1);
    const { result } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );

    expect(FakeWebSocket.instances).toHaveLength(1);
    const socket = FakeWebSocket.instances[0];
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    expect(socket.url).toBe(
      `${protocol}//${window.location.host}/api/codenames/ws?roomId=room-1`,
    );
    expect(result.current.snapshot).toEqual(initial);
    expect(result.current.status).toBe("connecting");
    expect(result.current.error).toBeNull();

    act(() => {
      socket.open();
    });
    expect(result.current.status).toBe("open");
  });

  it("updates the snapshot from state frames and exposes error frames", () => {
    const initial = snapshot(1);
    const next = snapshot(2);
    const { result } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const socket = FakeWebSocket.instances[0];

    act(() => {
      socket.open();
      socket.serverMessage({ type: "state", snapshot: next });
    });
    expect(result.current.snapshot).toEqual(next);

    act(() => {
      socket.serverError("Invalid message");
    });
    expect(result.current.error).toBe("Invalid message");
  });

  it("ignores stale snapshot versions and applies newer ones", () => {
    const initial = snapshot(3);
    const newest = snapshot(5);
    const stale = snapshot(2);
    const { result } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const socket = FakeWebSocket.instances[0];

    act(() => {
      socket.open();
    });

    act(() => {
      socket.serverMessage({ type: "state", snapshot: stale });
    });
    expect(result.current.snapshot).toEqual(initial);

    act(() => {
      socket.serverMessage({ type: "state", snapshot: newest });
    });
    expect(result.current.snapshot).toEqual(newest);

    act(() => {
      socket.serverMessage({ type: "state", snapshot: snapshot(4) });
    });
    expect(result.current.snapshot).toEqual(newest);
  });

  it("sends actions only while the socket is open", () => {
    const initial = snapshot(1);
    const { result } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const socket = FakeWebSocket.instances[0];
    const action = { type: "agree" } as const;

    expect(result.current.sendAction(action)).toBe(false);

    act(() => {
      socket.open();
    });
    expect(result.current.sendAction(action)).toBe(true);
    expect(socket.sent).toEqual([
      JSON.stringify({ type: "action", action }),
    ]);
  });

  it("reconnects with backoff after close and applies the latest state", () => {
    const initial = snapshot(1);
    const { result } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const first = FakeWebSocket.instances[0];

    act(() => {
      first.open();
    });

    act(() => {
      first.close();
    });
    expect(result.current.status).toBe("reconnecting");
    expect(FakeWebSocket.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(999);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    const second = FakeWebSocket.instances[1];
    expect(second.url).toBe(first.url);

    const latest = snapshot(3);
    act(() => {
      second.open();
      second.serverMessage({ type: "state", snapshot: latest });
    });
    expect(result.current.status).toBe("open");
    expect(result.current.snapshot).toEqual(latest);

    // Failing to open doubles the next backoff delay up to the 30s cap.
    act(() => {
      second.close();
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const third = FakeWebSocket.instances[2];
    act(() => {
      third.close();
    });
    act(() => {
      vi.advanceTimersByTime(1999);
    });
    expect(FakeWebSocket.instances).toHaveLength(3);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(FakeWebSocket.instances).toHaveLength(4);
  });

  it("closes the socket and clears reconnect timers on unmount", () => {
    const initial = snapshot(1);
    const { result, unmount } = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const socket = FakeWebSocket.instances[0];

    act(() => {
      socket.open();
    });
    act(() => {
      socket.close();
    });
    expect(result.current.status).toBe("reconnecting");

    unmount();

    expect(FakeWebSocket.instances[0].closed).toBe(true);
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(FakeWebSocket.instances).toHaveLength(1);

    // Unmounting an active socket closes it as well.
    const secondHook = renderHook(() =>
      useCodenamesSocket("room-1", initial),
    );
    const active = FakeWebSocket.instances[1];
    act(() => {
      active.open();
    });
    secondHook.unmount();
    expect(active.closed).toBe(true);
  });
});
