import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/upload/route";
import type { SessionUser } from "@/lib/authz";
import { MAX_UPLOAD_BYTES } from "@/lib/media";

const { handleUploadMock, getRequestUserMock } = vi.hoisted(() => ({
  handleUploadMock: vi.fn(),
  getRequestUserMock: vi.fn(),
}));

vi.mock("@vercel/blob/client", () => ({
  handleUpload: handleUploadMock,
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: getRequestUserMock,
}));

function user(role: SessionUser["role"]): SessionUser {
  return {
    id: `${role}-1`,
    email: `${role}@example.com`,
    name: role,
    nickname: null,
    image: null,
    role,
  };
}

function uploadRequest(pathname = "memories/member-1/test.jpg") {
  return new Request("http://x/api/upload", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      type: "blob.generate-client-token",
      payload: { pathname },
    }),
  });
}

describe("POST /api/upload", () => {
  beforeEach(() => {
    getRequestUserMock.mockReset();
    handleUploadMock.mockReset();
    handleUploadMock.mockImplementation(
      async ({ body, onBeforeGenerateToken, onUploadCompleted }) => {
        const pathname =
          (body.payload as { pathname?: string } | undefined)?.pathname ?? "";
        const options = await onBeforeGenerateToken(pathname, null);
        return {
          token: onUploadCompleted
            ? { ...options, callbackUrl: "https://x/api/upload" }
            : options,
          uploadUrl: "https://blob.example/upload",
        };
      },
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns 401 without a session", async () => {
    getRequestUserMock.mockResolvedValue(null);
    const response = await POST(uploadRequest());

    expect(response.status).toBe(401);
    expect(handleUploadMock).not.toHaveBeenCalled();
  });

  it("returns 403 for a guest", async () => {
    getRequestUserMock.mockResolvedValue(user("guest"));
    const response = await POST(uploadRequest());

    expect(response.status).toBe(403);
    expect(handleUploadMock).not.toHaveBeenCalled();
  });

  it("returns upload token options for a member", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(uploadRequest());

    expect(response.status).toBe(200);
    expect(handleUploadMock).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body.uploadUrl).toBe("https://blob.example/upload");
    expect(body.token.allowedContentTypes).toEqual(["image/*", "video/*"]);
    expect(body.token.maximumSizeInBytes).toBe(MAX_UPLOAD_BYTES);
    expect(body.token.addRandomSuffix).toBe(true);
  });

  it("returns upload token options for an admin", async () => {
    getRequestUserMock.mockResolvedValue(user("admin"));
    const response = await POST(uploadRequest("memories/admin-1/test.jpg"));

    expect(response.status).toBe(200);
    expect(handleUploadMock).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body.token.allowedContentTypes).toEqual(["image/*", "video/*"]);
    expect(body.token.maximumSizeInBytes).toBe(MAX_UPLOAD_BYTES);
    expect(body.token.addRandomSuffix).toBe(true);
  });

  it("accepts an owned poster path", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(uploadRequest("posters/member-1/poster.jpg"));

    expect(response.status).toBe(200);
    expect(handleUploadMock).toHaveBeenCalledTimes(1);
  });

  it("rejects another user's media path", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(uploadRequest("memories/other/test.jpg"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Upload path is not owned by the current user",
    });
  });

  it("rejects another user's poster path", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(uploadRequest("posters/other/poster.jpg"));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Upload path is not owned by the current user",
    });
  });

  it("does not register an upload-completed callback on the client token", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(uploadRequest());

    expect(response.status).toBe(200);
    const options = handleUploadMock.mock.calls[0][0];
    expect(options.onUploadCompleted).toBeUndefined();
    const body = await response.json();
    expect(body.token.callbackUrl).toBeUndefined();
  });

  it("rejects an unauthenticated blob.upload-completed event", async () => {
    getRequestUserMock.mockResolvedValue(null);
    const response = await POST(
      new Request("http://x/api/upload", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-vercel-signature": "deadbeef",
        },
        body: JSON.stringify({
          type: "blob.upload-completed",
          payload: {
            blob: {
              url: "https://blob.example/memories/test.jpg",
              pathname: "memories/test.jpg",
              contentType: "image/jpeg",
              contentDisposition: "inline",
              size: 10,
              uploadedAt: "2026-12-31T00:00:00.000Z",
            },
            tokenPayload: null,
          },
        }),
      }),
    );

    expect(response.status).toBe(401);
    expect(handleUploadMock).not.toHaveBeenCalled();
  });
});
