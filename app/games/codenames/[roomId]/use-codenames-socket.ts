"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CodenamesAction,
  RoomSnapshot,
} from "@/lib/codenames/types";

export type CodenamesSocketStatus =
  | "connecting"
  | "open"
  | "reconnecting"
  | "closed";

export type UseCodenamesSocketResult = {
  snapshot: RoomSnapshot;
  status: CodenamesSocketStatus;
  sendAction: (action: CodenamesAction) => boolean;
  error: string | null;
};

const INITIAL_RECONNECT_DELAY_MS = 1_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const OPEN_READY_STATE = 1;

function buildSocketUrl(roomId: string): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/api/codenames/ws?roomId=${encodeURIComponent(roomId)}`;
}

function addListener(
  socket: WebSocket,
  type: "open" | "message" | "close" | "error",
  listener: (event: unknown) => void,
): void {
  if (typeof socket.addEventListener === "function") {
    socket.addEventListener(type, listener as EventListener);
    return;
  }
  socket[`on${type}`] = listener as never;
}

export function useCodenamesSocket(
  roomId: string,
  initialSnapshot: RoomSnapshot,
): UseCodenamesSocketResult {
  const [snapshot, setSnapshot] = useState<RoomSnapshot>(initialSnapshot);
  const [status, setStatus] =
    useState<CodenamesSocketStatus>("connecting");
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const latestVersionRef = useRef(initialSnapshot.version);

  useEffect(() => {
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    function clearReconnectTimer() {
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    }

    function scheduleReconnect() {
      if (disposed || reconnectTimer !== null) {
        return;
      }
      const delay = Math.min(
        INITIAL_RECONNECT_DELAY_MS * 2 ** attempts,
        MAX_RECONNECT_DELAY_MS,
      );
      attempts += 1;
      setStatus("reconnecting");
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    }

    function handleFrame(raw: unknown) {
      if (typeof raw !== "string") {
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== "object") {
        return;
      }
      const frame = parsed as {
        type?: unknown;
        snapshot?: unknown;
        message?: unknown;
        code?: unknown;
      };
      if (frame.type === "state" && frame.snapshot) {
        const nextSnapshot = frame.snapshot as RoomSnapshot;
        if (
          typeof nextSnapshot.version === "number" &&
          Number.isFinite(nextSnapshot.version)
        ) {
          if (nextSnapshot.version < latestVersionRef.current) {
            return;
          }
          latestVersionRef.current = nextSnapshot.version;
        }
        setSnapshot(nextSnapshot);
        setError(null);
        return;
      }
      if (frame.type === "error") {
        const message =
          typeof frame.message === "string" && frame.message.length > 0
            ? frame.message
            : typeof frame.code === "string" && frame.code.length > 0
              ? frame.code
              : "Socket error";
        setError(message);
      }
    }

    function connect() {
      if (disposed) {
        return;
      }
      let socket: WebSocket;
      try {
        socket = new WebSocket(buildSocketUrl(roomId));
      } catch {
        scheduleReconnect();
        return;
      }
      socketRef.current = socket;

      addListener(socket, "open", () => {
        if (disposed || socketRef.current !== socket) {
          return;
        }
        attempts = 0;
        setStatus("open");
        setError(null);
      });

      addListener(socket, "message", (event) => {
        if (disposed || socketRef.current !== socket) {
          return;
        }
        const data = (event as { data?: unknown } | null)?.data;
        handleFrame(data);
      });

      addListener(socket, "close", () => {
        if (socketRef.current === socket) {
          socketRef.current = null;
        }
        if (disposed) {
          return;
        }
        scheduleReconnect();
      });

      addListener(socket, "error", () => {
        if (disposed || socketRef.current !== socket) {
          return;
        }
        setError("Connection error");
      });
    }

    connect();

    return () => {
      disposed = true;
      clearReconnectTimer();
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        try {
          socket.close();
        } catch {
          // Ignore close failures during cleanup.
        }
      }
    };
  }, [roomId]);

  const sendAction = useCallback((action: CodenamesAction): boolean => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== OPEN_READY_STATE) {
      return false;
    }
    try {
      socket.send(JSON.stringify({ type: "action", action }));
      return true;
    } catch {
      return false;
    }
  }, []);

  return { snapshot, status, sendAction, error };
}
