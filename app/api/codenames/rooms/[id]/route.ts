import { connection } from "next/server";
import { getRoomSnapshotForUser } from "@/lib/codenames/actions";
import { errorResponse, getGamesUser } from "../guard";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await connection();

  const auth = await getGamesUser(request);
  if (auth.response) {
    return auth.response;
  }

  const { id } = await params;

  try {
    const snapshot = await getRoomSnapshotForUser(auth.user.id, id);
    if (!snapshot) {
      return Response.json({ error: "Room not found" }, { status: 404 });
    }
    return Response.json({ snapshot });
  } catch (error) {
    return errorResponse(error);
  }
}
