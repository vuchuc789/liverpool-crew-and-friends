import { getRequestUser } from "@/lib/authz";
import { updateUserNickname } from "@/lib/user-store";

export const MAX_NICKNAME_LENGTH = 40;

export async function PATCH(request: Request) {
  const user = await getRequestUser(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "guest") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    !("nickname" in body) ||
    typeof (body as { nickname?: unknown }).nickname !== "string"
  ) {
    return Response.json({ error: "Nickname is required" }, { status: 400 });
  }

  const nickname = (body as { nickname: string }).nickname.trim();
  if (nickname.length > MAX_NICKNAME_LENGTH) {
    return Response.json(
      { error: `Nickname must be ${MAX_NICKNAME_LENGTH} characters or fewer` },
      { status: 400 },
    );
  }

  const value = nickname || null;
  await updateUserNickname(user.id, value);
  return Response.json({ nickname: value });
}
