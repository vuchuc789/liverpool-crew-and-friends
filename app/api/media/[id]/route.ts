import { del } from "@vercel/blob";
import { getRequestUser } from "@/lib/authz";
import { deleteMediaRow, findMediaForDeletion } from "@/lib/media-store";

export async function DELETE(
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

  const { id } = await params;
  const record = await findMediaForDeletion(id);
  if (!record) {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
  if (user.role !== "admin" && record.ownerId !== user.id) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const paths = [record.pathname, record.posterPathname].filter(
    (path): path is string => Boolean(path),
  );

  try {
    await del(paths);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Blob deletion failed";
    return Response.json({ error: message }, { status: 500 });
  }

  await deleteMediaRow(id);
  return new Response(null, { status: 204 });
}
