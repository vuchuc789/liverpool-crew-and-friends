import { connection } from "next/server";
import {
  getRoomSnapshotForUser,
  joinCodenamesRoom,
} from "@/lib/codenames/actions";
import { isCodenamesRoomId } from "@/lib/codenames/ids";
import type { Team } from "@/lib/codenames/types";
import {
  errorResponse,
  getGamesUser,
  parseOptionalJsonObject,
} from "../../guard";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await getGamesUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id } = await params;
  if (!isCodenamesRoomId(id)) {
    return Response.json({ error: "Room not found" }, { status: 404 });
  }
  const parsed = await parseOptionalJsonObject(request);
  if (parsed.response) {
    return parsed.response;
  }

  const rawTeam = parsed.value.team;
  if (rawTeam !== undefined && rawTeam !== "red" && rawTeam !== "blue") {
    return Response.json({ error: "Invalid team" }, { status: 400 });
  }
  const team = rawTeam as Team | undefined;

  try {
    await joinCodenamesRoom(id, auth.user.id, team);
    const snapshot = await getRoomSnapshotForUser(auth.user.id, id);
    return Response.json(snapshot ? { snapshot } : { ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
