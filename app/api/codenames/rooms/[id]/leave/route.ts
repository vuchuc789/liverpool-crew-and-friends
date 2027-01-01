import { connection } from "next/server";
import { leaveCodenamesRoom } from "@/lib/codenames/actions";
import { isCodenamesRoomId } from "@/lib/codenames/ids";
import { errorResponse, getGamesUser } from "../../guard";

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

  try {
    const result = await leaveCodenamesRoom(id, auth.user.id);
    return Response.json({ closed: result.closed });
  } catch (error) {
    return errorResponse(error);
  }
}
