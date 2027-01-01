import type { SessionUser } from "@/lib/authz";
import { getOnlineUserIds } from "@/lib/codenames/presence";
import { buildRoomSnapshot } from "@/lib/codenames/projection";
import { publishRoomChanged } from "@/lib/codenames/realtime";
import { effectiveRole } from "@/lib/roles";
import {
  createRoom,
  getRoomForUser,
  getRoomMembership,
  getUserAuthState,
  joinRoom,
  leaveRoom,
  listRooms,
  loadRoomState,
  withRoomTransition,
} from "@/lib/codenames/store";
import { applyRoomAction } from "@/lib/codenames/transitions";
import {
  CodenamesError,
  type CodenamesAction,
  type FullRoomState,
  type RoomSnapshot,
  type Team,
} from "@/lib/codenames/types";

export { getRoomForUser, listRooms };

async function publishSafely(roomId: string, version: number): Promise<void> {
  try {
    await publishRoomChanged(roomId, version);
  } catch (error) {
    console.error("Failed to publish Codenames room change", error);
  }
}

async function loadOnlineUserIdsSafely(roomId: string): Promise<Set<string>> {
  try {
    return await getOnlineUserIds(roomId);
  } catch (error) {
    console.error("Failed to load Codenames presence", error);
    return new Set();
  }
}

export async function performRoomAction(
  actor: SessionUser,
  roomId: string,
  action: CodenamesAction,
): Promise<FullRoomState> {
  if (actor.role === "guest") {
    throw new CodenamesError("Forbidden", "FORBIDDEN");
  }

  const currentUser = await getUserAuthState(actor.id);
  if (
    !currentUser ||
    effectiveRole({ email: currentUser.email, role: currentUser.role }) ===
      "guest"
  ) {
    throw new CodenamesError("Forbidden", "FORBIDDEN");
  }

  const onlineUserIds = await loadOnlineUserIdsSafely(roomId);
  const next = await withRoomTransition(roomId, (state) =>
    applyRoomAction(state, { userId: actor.id }, action, { onlineUserIds }),
  );

  await publishSafely(roomId, next.room.version);
  return next;
}

export async function getRoomSnapshotForUser(
  userId: string,
  roomId: string,
): Promise<RoomSnapshot | null> {
  const [state, membership] = await Promise.all([
    loadRoomState(roomId),
    getRoomMembership(roomId, userId),
  ]);
  if (!state || !membership) {
    return null;
  }
  const activeMember = state.players.some(
    (player) => player.userId === userId && !player.hasLeft,
  );
  if (!activeMember) {
    return null;
  }
  const onlineUserIds = await loadOnlineUserIdsSafely(roomId);
  try {
    return buildRoomSnapshot(state, { userId, onlineUserIds });
  } catch (error) {
    if (error instanceof CodenamesError && error.code === "FORBIDDEN") {
      return null;
    }
    throw error;
  }
}

export async function createCodenamesRoom(userId: string): Promise<string> {
  const roomId = await createRoom(userId);
  await publishSafely(roomId, 1);
  return roomId;
}

export async function joinCodenamesRoom(
  roomId: string,
  userId: string,
  team?: Team,
): Promise<FullRoomState | null> {
  await joinRoom(roomId, userId, team);
  const state = await loadRoomState(roomId);
  if (!state) {
    return null;
  }
  await publishSafely(roomId, state.room.version);
  return state;
}

export async function leaveCodenamesRoom(
  roomId: string,
  userId: string,
): Promise<{
  closed: boolean;
  reserved: boolean;
  state: FullRoomState | null;
}> {
  const result = await leaveRoom(roomId, userId);
  const reserved = result.reserved ?? false;
  if (result.closed) {
    // Version 0 is the close signal: listeners reload the room, get null,
    // and answer NOT_FOUND to any sockets still attached.
    await publishSafely(roomId, 0);
    return { closed: true, reserved, state: null };
  }
  const state = await loadRoomState(roomId);
  if (state) {
    await publishSafely(roomId, state.room.version);
  }
  return { closed: false, reserved, state };
}
