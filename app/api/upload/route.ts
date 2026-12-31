import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getRequestUser } from "@/lib/authz";
import { MAX_UPLOAD_BYTES } from "@/lib/media";
import { isOwnedMediaPath, isOwnedPosterPath } from "@/lib/upload-paths";

export async function POST(request: Request) {
  const user = await getRequestUser(request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role === "guest") {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const allowed =
          isOwnedMediaPath(user.id, pathname) ||
          isOwnedPosterPath(user.id, pathname);
        if (!allowed) {
          throw new Error("Upload path is not owned by the current user");
        }
        return {
          allowedContentTypes: ["image/*", "video/*"],
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
        };
      },
    });
    return Response.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    return Response.json({ error: message }, { status: 400 });
  }
}
