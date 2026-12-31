import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/upload/route";
import { createAdminSessionToken } from "@/lib/auth";
import { MAX_UPLOAD_BYTES } from "@/lib/media";

const { handleUploadMock } = vi.hoisted(() => ({
  handleUploadMock: vi.fn(),
}));

vi.mock("@vercel/blob/client", () => ({
  handleUpload: handleUploadMock,
}));

describe("POST /api/upload", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_SECRET", "test-secret");
    handleUploadMock.mockReset();
    handleUploadMock.mockImplementation(async ({ onBeforeGenerateToken }) => {
      const options = await onBeforeGenerateToken("memories/test.jpg", null);
      return { token: options, uploadUrl: "https://blob.example/upload" };
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects requests without the admin cookie", async () => {
    const response = await POST(
      new Request("http://x/api/upload", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "blob.generate-client-token", payload: {} }),
      }),
    );

    expect(response.status).toBe(401);
    expect(handleUploadMock).not.toHaveBeenCalled();
  });

  it("returns upload token options for an authenticated admin", async () => {
    const token = createAdminSessionToken("test-secret");
    const response = await POST(
      new Request("http://x/api/upload", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: `lcf_admin=${token}`,
        },
        body: JSON.stringify({ type: "blob.generate-client-token", payload: {} }),
      }),
    );

    expect(response.status).toBe(200);
    expect(handleUploadMock).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body.uploadUrl).toBe("https://blob.example/upload");
    expect(body.token.allowedContentTypes).toEqual(["image/*", "video/*"]);
    expect(body.token.maximumSizeInBytes).toBe(MAX_UPLOAD_BYTES);
    expect(body.token.addRandomSuffix).toBe(true);
  });
});
