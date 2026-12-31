import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/media/route";
import { DELETE } from "@/app/api/media/[id]/route";
import { createAdminSessionToken } from "@/lib/auth";
import type { GalleryMedia } from "@/lib/media";

const {
  listMediaMock,
  createMediaMock,
  findMediaForDeletionMock,
  deleteMediaRowMock,
  delMock,
} = vi.hoisted(() => ({
  listMediaMock: vi.fn(),
  createMediaMock: vi.fn(),
  findMediaForDeletionMock: vi.fn(),
  deleteMediaRowMock: vi.fn(),
  delMock: vi.fn(),
}));

vi.mock("@/lib/media-store", () => ({
  listMedia: listMediaMock,
  createMedia: createMediaMock,
  findMediaForDeletion: findMediaForDeletionMock,
  deleteMediaRow: deleteMediaRowMock,
}));

vi.mock("@vercel/blob", () => ({
  del: delMock,
}));

const sampleItem: GalleryMedia = {
  id: "media-1",
  type: "photo",
  url: "https://blob.example/memories/photo.jpg",
  posterUrl: null,
  width: 1200,
  height: 800,
  caption: "A caption",
  location: "Liverpool",
  event: null,
  takenAt: "2026-01-15",
  durationSeconds: null,
  size: 2048,
  createdAt: "2026-01-15T12:00:00.000Z",
};

function adminHeaders() {
  return {
    "content-type": "application/json",
    cookie: `lcf_admin=${createAdminSessionToken("test-secret")}`,
  };
}

function postRequest(body: unknown, headers: Record<string, string>) {
  return new Request("http://x/api/media", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

describe("media routes", () => {
  beforeEach(() => {
    vi.stubEnv("ADMIN_SECRET", "test-secret");
    listMediaMock.mockReset();
    createMediaMock.mockReset();
    findMediaForDeletionMock.mockReset();
    deleteMediaRowMock.mockReset();
    delMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("GET /api/media returns items with 200", async () => {
    listMediaMock.mockResolvedValue([sampleItem]);
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [sampleItem] });
  });

  it("POST /api/media without cookie returns 401 and does not create", async () => {
    const response = await POST(
      postRequest(
        {
          blobUrl: "https://blob.example/memories/photo.jpg",
          pathname: "memories/photo.jpg",
          contentType: "image/jpeg",
          size: 2048,
          takenAt: "2026-01-15",
        },
        { "content-type": "application/json" },
      ),
    );
    expect(response.status).toBe(401);
    expect(createMediaMock).not.toHaveBeenCalled();
  });

  it("POST /api/media rejects invalid contentType, oversized size, and impossible dates", async () => {
    const invalidBodies = [
      {
        blobUrl: "https://blob.example/memories/doc.pdf",
        pathname: "memories/doc.pdf",
        contentType: "application/pdf",
        size: 2048,
        takenAt: "2026-01-15",
      },
      {
        blobUrl: "https://blob.example/memories/big.jpg",
        pathname: "memories/big.jpg",
        contentType: "image/jpeg",
        size: 100 * 1024 * 1024 + 1,
        takenAt: "2026-01-15",
      },
      {
        blobUrl: "https://blob.example/memories/photo.jpg",
        pathname: "memories/photo.jpg",
        contentType: "image/jpeg",
        size: 2048,
        takenAt: "2026-02-30",
      },
    ];

    for (const body of invalidBodies) {
      const response = await POST(postRequest(body, adminHeaders()));
      expect(response.status).toBe(400);
    }
    expect(createMediaMock).not.toHaveBeenCalled();
  });

  it("POST /api/media rejects malformed JSON", async () => {
    const response = await POST(
      new Request("http://x/api/media", {
        method: "POST",
        headers: adminHeaders(),
        body: "{not json",
      }),
    );
    expect(response.status).toBe(400);
    expect(createMediaMock).not.toHaveBeenCalled();
  });

  it("POST /api/media creates valid photo metadata", async () => {
    const input = {
      blobUrl: "https://blob.example/memories/photo.jpg",
      pathname: "memories/photo.jpg",
      contentType: "image/jpeg",
      size: 2048,
      width: 1200,
      height: 800,
      caption: "A caption",
      location: "Liverpool",
      takenAt: "2026-01-15",
    };
    createMediaMock.mockResolvedValue(sampleItem);

    const response = await POST(postRequest(input, adminHeaders()));

    expect(response.status).toBe(201);
    expect(createMediaMock).toHaveBeenCalledWith(input);
    expect(await response.json()).toEqual({ item: sampleItem });
  });

  it("DELETE /api/media/[id] without cookie returns 401", async () => {
    const response = await DELETE(
      new Request("http://x/api/media/media-1", { method: "DELETE" }),
      { params: Promise.resolve({ id: "media-1" }) },
    );
    expect(response.status).toBe(401);
    expect(findMediaForDeletionMock).not.toHaveBeenCalled();
    expect(delMock).not.toHaveBeenCalled();
    expect(deleteMediaRowMock).not.toHaveBeenCalled();
  });

  it("DELETE /api/media/[id] returns 404 when missing", async () => {
    findMediaForDeletionMock.mockResolvedValue(null);
    const response = await DELETE(
      new Request("http://x/api/media/missing", {
        method: "DELETE",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: "missing" }) },
    );
    expect(response.status).toBe(404);
    expect(delMock).not.toHaveBeenCalled();
    expect(deleteMediaRowMock).not.toHaveBeenCalled();
  });

  it("DELETE /api/media/[id] deletes video and poster blobs then the row", async () => {
    const calls: string[] = [];
    findMediaForDeletionMock.mockResolvedValue({
      id: "media-1",
      pathname: "memories/v.mp4",
      posterPathname: "posters/v.jpg",
    });
    delMock.mockImplementation(async () => {
      calls.push("del");
    });
    deleteMediaRowMock.mockImplementation(async () => {
      calls.push("deleteMediaRow");
    });

    const response = await DELETE(
      new Request("http://x/api/media/media-1", {
        method: "DELETE",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: "media-1" }) },
    );

    expect(response.status).toBe(204);
    expect(delMock).toHaveBeenCalledWith(["memories/v.mp4", "posters/v.jpg"]);
    expect(deleteMediaRowMock).toHaveBeenCalledWith("media-1");
    expect(calls).toEqual(["del", "deleteMediaRow"]);
  });

  it("DELETE /api/media/[id] returns 500 and keeps row when blob delete fails", async () => {
    findMediaForDeletionMock.mockResolvedValue({
      id: "media-1",
      pathname: "memories/v.mp4",
      posterPathname: null,
    });
    delMock.mockRejectedValue(new Error("blob delete failed"));

    const response = await DELETE(
      new Request("http://x/api/media/media-1", {
        method: "DELETE",
        headers: adminHeaders(),
      }),
      { params: Promise.resolve({ id: "media-1" }) },
    );

    expect(response.status).toBe(500);
    expect(delMock).toHaveBeenCalledWith(["memories/v.mp4"]);
    expect(deleteMediaRowMock).not.toHaveBeenCalled();
  });
});
