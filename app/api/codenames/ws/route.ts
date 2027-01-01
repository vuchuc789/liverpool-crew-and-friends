import { upgradeWebSocket } from "@vercel/functions";
import { connection } from "next/server";
import { getRequestUser } from "@/lib/authz";
import { getRoomMembership } from "@/lib/codenames/store";
import { attachSocket } from "@/lib/codenames/ws-hub";

const MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_ROOM_ID_LENGTH = 128;

function errorResponse(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

function parseRoomId(request: Request): string | null {
  let raw: string | null;
  try {
    raw = new URL(request.url).searchParams.get("roomId");
  } catch {
    return null;
  }
  const roomId = raw?.trim();
  if (
    !roomId ||
    roomId.length > MAX_ROOM_ID_LENGTH ||
    /[\s/?#]/.test(roomId)
  ) {
    return null;
  }
  return roomId;
}

export async function GET(request: Request) {
  await connection();

  const user = await getRequestUser(request);
  if (!user) {
    return errorResponse("Unauthorized", 401);
  }
  if (user.role !== "member" && user.role !== "admin") {
    return errorResponse("Forbidden", 403);
  }

  const roomId = parseRoomId(request);
  if (!roomId) {
    return errorResponse("Invalid roomId", 400);
  }

  const membership = await getRoomMembership(roomId, user.id);
  if (!membership) {
    return errorResponse("Forbidden", 403);
  }
  const membershipState = membership as {
    leftAt?: unknown;
    hasLeft?: unknown;
  };
  if (membershipState.leftAt || membershipState.hasLeft) {
    return errorResponse("Forbidden", 403);
  }

  return upgradeWebSocket(
    (ws) => {
      void attachSocket(ws, user, roomId);
    },
    { maxPayload: MAX_PAYLOAD_BYTES },
  );
}
