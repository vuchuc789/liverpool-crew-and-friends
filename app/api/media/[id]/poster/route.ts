import { del } from "@vercel/blob";
import { z } from "zod";
import { getRequestUser } from "@/lib/authz";
import { findMediaForDeletion, updateMediaPoster } from "@/lib/media-store";
import { isOwnedPosterPath } from "@/lib/upload-paths";

const posterSchema = z.object({
  posterUrl: z.string().url(),
  posterPathname: z.string().trim().min(1),
});

async function handlePosterUpdate(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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

  const parsed = posterSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Invalid poster metadata" }, { status: 400 });
  }

  const { id } = await params;
  const record = await findMediaForDeletion(id);
  if (!record) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  if (user.role !== "admin" && record.ownerId !== user.id) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!isOwnedPosterPath(user.id, parsed.data.posterPathname)) {
    return Response.json(
      { error: "Poster pathname is not owned by the current user" },
      { status: 403 },
    );
  }

  const item = await updateMediaPoster(id, parsed.data);
  if (!item) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  if (
    record.posterPathname &&
    record.posterPathname !== parsed.data.posterPathname
  ) {
    try {
      await del(record.posterPathname);
    } catch (error) {
      console.error("Failed to delete old poster blob", error);
    }
  }

  return Response.json({ item });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handlePosterUpdate(request, context);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return handlePosterUpdate(request, context);
}
