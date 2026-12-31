import { connection } from "next/server";
import { getRequestUser, type SessionUser } from "@/lib/authz";
import { createMediaSchema } from "@/lib/media";
import { createMedia, listMedia, listMediaByOwner } from "@/lib/media-store";
import { isOwnedMediaPath, isOwnedPosterPath } from "@/lib/upload-paths";

async function requireMemberApi(
  request: Request,
): Promise<{ user: SessionUser } | { response: Response }> {
  const user = await getRequestUser(request);
  if (!user) {
    return {
      response: Response.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (user.role === "guest") {
    return { response: Response.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function GET(request: Request) {
  await connection();
  const auth = await requireMemberApi(request);
  if ("response" in auth) {
    return auth.response;
  }

  const items =
    auth.user.role === "admin"
      ? await listMedia()
      : await listMediaByOwner(auth.user.id);
  return Response.json({ items });
}

export async function POST(request: Request) {
  const auth = await requireMemberApi(request);
  if ("response" in auth) {
    return auth.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createMediaSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid media metadata", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  if (!isOwnedMediaPath(auth.user.id, parsed.data.pathname)) {
    return Response.json(
      { error: "Media pathname is not owned by the current user" },
      { status: 403 },
    );
  }
  if (
    parsed.data.posterPathname != null &&
    !isOwnedPosterPath(auth.user.id, parsed.data.posterPathname)
  ) {
    return Response.json(
      { error: "Poster pathname is not owned by the current user" },
      { status: 403 },
    );
  }

  const item = await createMedia(parsed.data, auth.user.id);
  return Response.json({ item }, { status: 201 });
}
