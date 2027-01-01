import { connection } from "next/server";
import {
  createCodenamesRoom,
  getRoomForUser,
  listRooms,
} from "@/lib/codenames/actions";
import { errorResponse, getGamesUser } from "./guard";

export async function GET(request: Request) {
  await connection();

  const auth = await getGamesUser(request);
  if (auth.response) {
    return auth.response;
  }

  try {
    const [rooms, current] = await Promise.all([
      listRooms(),
      getRoomForUser(auth.user.id),
    ]);
    return Response.json({
      rooms,
      currentRoomId: current?.roomId ?? null,
      currentRoomHasLeft: current?.hasLeft ?? false,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  await connection();

  const auth = await getGamesUser(request);
  if (auth.response) {
    return auth.response;
  }

  try {
    const roomId = await createCodenamesRoom(auth.user.id);
    return Response.json({ roomId }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
