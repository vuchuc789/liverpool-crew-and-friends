import { isAdminRequest } from "@/lib/auth";
import { createMediaSchema } from "@/lib/media";
import { createMedia, listMedia } from "@/lib/media-store";

export async function GET() {
  const items = await listMedia();
  return Response.json({ items });
}

export async function POST(request: Request) {
  if (!isAdminRequest(request, process.env.ADMIN_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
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

  const item = await createMedia(parsed.data);
  return Response.json({ item }, { status: 201 });
}
