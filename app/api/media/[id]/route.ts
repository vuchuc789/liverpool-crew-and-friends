import { del } from "@vercel/blob";
import { isAdminRequest } from "@/lib/auth";
import { deleteMediaRow, findMediaForDeletion } from "@/lib/media-store";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isAdminRequest(request, process.env.ADMIN_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const record = await findMediaForDeletion(id);
  if (!record) {
    return Response.json({ error: "Not found" }, { status: 404 });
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
