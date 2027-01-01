import { randomUUID } from "node:crypto";
import type { SessionUser } from "@/lib/authz";
import { performRoomAction } from "@/lib/codenames/actions";
import {
  getOnlineUserIds,
  registerConnection,
  touchConnection,
  unregisterConnection,
} from "@/lib/codenames/presence";
import { buildRoomSnapshot } from "@/lib/codenames/projection";
import { subscribeToRoom } from "@/lib/codenames/realtime";
import { loadRoomState } from "@/lib/codenames/store";
import {
  CodenamesError,
  codenamesActionSchema,
  type CodenamesAction,
  type FullRoomState,
} from "@/lib/codenames/types";

export type WebSocketLike = {
  readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  on(event: string, listener: (...args: never[]) => void): unknown;
};

type SocketEntry = {
  ws: WebSocketLike;
  user: SessionUser;
  roomId: string;
  connectionId: string;
};

const HEARTBEAT_INTERVAL_MS = 10_000;
const MAX_MESSAGE_LENGTH = 4_096;
const OPEN_STATE = 1;

const socketsByRoom = new Map<string, Set<SocketEntry>>();
const entriesBySocket = new Map<WebSocketLike, SocketEntry>();
const roomUnsubscribers = new Map<string, () => void>();
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

type SocketLifecycle = {
  closed: boolean;
};

const socketLifecycles = new WeakMap<WebSocketLike, SocketLifecycle>();

function sendFrame(ws: WebSocketLike, frame: unknown): void {
  if (ws.readyState !== OPEN_STATE) {
    return;
  }
  try {
    ws.send(JSON.stringify(frame));
  } catch (error) {
    console.error("Codenames socket send error", error);
  }
}

function sendError(ws: WebSocketLike, code: string, message: string): void {
  sendFrame(ws, { type: "error", code, message });
}

function closeSocket(ws: WebSocketLike, code: number, reason: string): void {
  try {
    ws.close(code, reason);
  } catch (error) {
    console.error("Codenames socket close error", error);
  }
}

function unlinkEntry(entry: SocketEntry): boolean {
  if (entriesBySocket.get(entry.ws) !== entry) {
    return false;
  }
  entriesBySocket.delete(entry.ws);

  const roomEntries = socketsByRoom.get(entry.roomId);
  if (roomEntries) {
    roomEntries.delete(entry);
    if (roomEntries.size === 0) {
      socketsByRoom.delete(entry.roomId);
      const unsubscribe = roomUnsubscribers.get(entry.roomId);
      if (unsubscribe) {
        roomUnsubscribers.delete(entry.roomId);
        try {
          unsubscribe();
        } catch (error) {
          console.error("Codenames room unsubscribe error", error);
        }
      }
    }
  }
  stopHeartbeatIfEmpty();
  return true;
}

async function removeEntry(entry: SocketEntry): Promise<void> {
  if (!unlinkEntry(entry)) {
    return;
  }
  try {
    await unregisterConnection(entry.roomId, entry.connectionId);
  } catch (error) {
    console.error("Codenames presence unregister error", error);
  }
}

async function heartbeat(): Promise<void> {
  const entries = [...entriesBySocket.values()];
  const roomIds = new Set(entries.map((entry) => entry.roomId));
  for (const entry of entries) {
    try {
      await touchConnection(entry.roomId, entry.connectionId);
    } catch (error) {
      console.error("Codenames presence touch error", error);
    }
  }
  for (const roomId of roomIds) {
    try {
      await getOnlineUserIds(roomId);
    } catch (error) {
      console.error("Codenames presence prune error", error);
    }
  }
}

function ensureHeartbeat(): void {
  if (heartbeatTimer !== null) {
    return;
  }
  heartbeatTimer = setInterval(() => {
    void heartbeat();
  }, HEARTBEAT_INTERVAL_MS);
  heartbeatTimer.unref?.();
}

function stopHeartbeatIfEmpty(): void {
  if (entriesBySocket.size === 0 && heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

export async function broadcastRoom(
  roomId: string,
  options?: { except?: WebSocketLike },
): Promise<void> {
  const entries = [...(socketsByRoom.get(roomId) ?? [])].filter(
    (entry) => entry.ws !== options?.except,
  );
  if (entries.length === 0) {
    return;
  }

  let state: FullRoomState | null;
  try {
    state = await loadRoomState(roomId);
  } catch (error) {
    console.error("Codenames room load error", error);
    return;
  }
  if (!state) {
    for (const entry of entries) {
      sendError(entry.ws, "NOT_FOUND", "Room not found");
      await removeEntry(entry);
      closeSocket(entry.ws, 1008, "Room not found");
    }
    return;
  }

  let onlineUserIds: Set<string>;
  try {
    onlineUserIds = await getOnlineUserIds(roomId);
  } catch (error) {
    console.error("Codenames presence load error", error);
    onlineUserIds = new Set();
  }

  const liveEntries = entries.filter(
    (entry) =>
      socketsByRoom.get(roomId)?.has(entry) &&
      !socketLifecycles.get(entry.ws)?.closed,
  );
  const detached: Array<{ entry: SocketEntry; code: string; reason: string }> =
    [];
  for (const entry of liveEntries) {
    try {
      const snapshot = buildRoomSnapshot(state, {
        userId: entry.user.id,
        onlineUserIds,
      });
      sendFrame(entry.ws, { type: "state", snapshot });
    } catch (error) {
      if (error instanceof CodenamesError) {
        sendError(entry.ws, error.code, error.message);
        if (error.code === "FORBIDDEN" || error.code === "NOT_FOUND") {
          detached.push({
            entry,
            code: error.code,
            reason:
              error.code === "FORBIDDEN" ? "Forbidden" : "Room not found",
          });
        }
      } else {
        console.error("Codenames snapshot build error", error);
      }
    }
  }

  if (detached.length > 0) {
    for (const { entry, reason } of detached) {
      await removeEntry(entry);
      closeSocket(entry.ws, 1008, reason);
    }
    if ((socketsByRoom.get(roomId)?.size ?? 0) > 0) {
      await broadcastRoom(roomId);
    }
  }
}

function ensureSocketListeners(ws: WebSocketLike): SocketLifecycle {
  const existing = socketLifecycles.get(ws);
  if (existing) {
    return existing;
  }
  const lifecycle: SocketLifecycle = { closed: false };
  socketLifecycles.set(ws, lifecycle);

  ws.on("message", (...args: unknown[]) => {
    if (lifecycle.closed) {
      return;
    }
    void handleSocketMessage(ws, args[0]).catch((error: unknown) => {
      console.error("Codenames socket message error", error);
    });
  });
  const handleDisconnect = () => {
    lifecycle.closed = true;
    void detachSocket(ws).catch((error: unknown) => {
      console.error("Codenames socket detach error", error);
    });
  };
  ws.on("close", handleDisconnect);
  ws.on("error", handleDisconnect);

  return lifecycle;
}

export async function attachSocket(
  ws: WebSocketLike,
  user: SessionUser,
  roomId: string,
): Promise<void> {
  const lifecycle = ensureSocketListeners(ws);
  const isClosed = () =>
    lifecycle.closed || ws.readyState !== OPEN_STATE;

  if (isClosed()) {
    return;
  }

  if (user.role === "guest") {
    sendError(ws, "FORBIDDEN", "Forbidden");
    ws.close(1008, "Forbidden");
    return;
  }

  if (entriesBySocket.has(ws)) {
    await detachSocket(ws);
    if (isClosed()) {
      return;
    }
  }

  let state: FullRoomState | null;
  try {
    state = await loadRoomState(roomId);
  } catch (error) {
    if (isClosed()) {
      return;
    }
    console.error("Codenames room load error", error);
    sendError(ws, "BAD_REQUEST", "Realtime service unavailable");
    closeSocket(ws, 1011, "Unavailable");
    return;
  }
  if (isClosed()) {
    return;
  }
  if (!state) {
    sendError(ws, "NOT_FOUND", "Room not found");
    closeSocket(ws, 1008, "Room not found");
    return;
  }
  const isActiveMember = state.players.some(
    (player) => player.userId === user.id && !player.hasLeft,
  );
  if (!isActiveMember) {
    sendError(ws, "FORBIDDEN", "Not a room member");
    closeSocket(ws, 1008, "Forbidden");
    return;
  }

  const connectionId = randomUUID();
  try {
    await registerConnection(roomId, user.id, connectionId);
  } catch (error) {
    if (isClosed()) {
      return;
    }
    console.error("Codenames presence register error", error);
    sendError(ws, "BAD_REQUEST", "Realtime service unavailable");
    ws.close(1011, "Unavailable");
    return;
  }
  if (isClosed()) {
    try {
      await unregisterConnection(roomId, connectionId);
    } catch (error) {
      console.error("Codenames presence unregister error", error);
    }
    return;
  }

  const entry: SocketEntry = {
    ws,
    user,
    roomId,
    connectionId,
  };
  entriesBySocket.set(ws, entry);
  let roomEntries = socketsByRoom.get(roomId);
  if (!roomEntries) {
    roomEntries = new Set();
    socketsByRoom.set(roomId, roomEntries);
  }
  const firstSocketInRoom = roomEntries.size === 0;
  roomEntries.add(entry);
  if (firstSocketInRoom) {
    try {
      roomUnsubscribers.set(
        roomId,
        subscribeToRoom(roomId, () => {
          void broadcastRoom(roomId);
        }),
      );
    } catch (error) {
      console.error("Codenames room subscribe error", error);
    }
  }
  ensureHeartbeat();

  await broadcastRoom(roomId);
}

export async function detachSocket(ws: WebSocketLike): Promise<void> {
  const entry = entriesBySocket.get(ws);
  if (!entry) {
    return;
  }
  const roomId = entry.roomId;
  await removeEntry(entry);
  await broadcastRoom(roomId);
}

function parseMessage(raw: unknown): string | null {
  if (typeof raw === "string") {
    return raw;
  }
  if (Buffer.isBuffer(raw)) {
    return raw.toString("utf8");
  }
  if (raw instanceof ArrayBuffer) {
    return Buffer.from(raw).toString("utf8");
  }
  if (Array.isArray(raw) && raw.every((chunk) => Buffer.isBuffer(chunk))) {
    return Buffer.concat(raw as Buffer[]).toString("utf8");
  }
  if (raw instanceof Uint8Array) {
    return Buffer.from(raw).toString("utf8");
  }
  return null;
}

function parseAction(raw: unknown): CodenamesAction | null {
  const text = parseMessage(raw);
  if (text === null || text.length > MAX_MESSAGE_LENGTH) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  let candidate = parsed;
  if (
    parsed &&
    typeof parsed === "object" &&
    (parsed as { type?: unknown }).type === "action"
  ) {
    candidate = (parsed as { action?: unknown }).action;
  }
  const result = codenamesActionSchema.safeParse(candidate);
  if (!result.success) {
    return null;
  }
  return result.data;
}

export async function handleSocketMessage(
  ws: WebSocketLike,
  raw: unknown,
): Promise<void> {
  const entry = entriesBySocket.get(ws);
  if (!entry) {
    return;
  }

  const action = parseAction(raw);
  if (action === null) {
    sendError(ws, "BAD_REQUEST", "Invalid message");
    return;
  }

  try {
    await performRoomAction(entry.user, entry.roomId, action);
    try {
      await broadcastRoom(entry.roomId);
    } catch (broadcastError) {
      console.error("Codenames local broadcast error", broadcastError);
    }
  } catch (error) {
    if (error instanceof CodenamesError) {
      sendError(ws, error.code, error.message);
    } else {
      console.error("Codenames action error", error);
      sendError(ws, "BAD_REQUEST", "Action failed");
    }
  }
}
