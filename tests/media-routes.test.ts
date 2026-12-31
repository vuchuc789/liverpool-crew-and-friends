import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/media/route";
import { DELETE } from "@/app/api/media/[id]/route";
import type { SessionUser } from "@/lib/authz";
import type { GalleryMedia } from "@/lib/media";

const {
  getRequestUserMock,
  listMediaMock,
  listMediaByOwnerMock,
  createMediaMock,
  findMediaForDeletionMock,
  deleteMediaRowMock,
  delMock,
} = vi.hoisted(() => ({
  getRequestUserMock: vi.fn(),
  listMediaMock: vi.fn(),
  listMediaByOwnerMock: vi.fn(),
  createMediaMock: vi.fn(),
  findMediaForDeletionMock: vi.fn(),
  deleteMediaRowMock: vi.fn(),
  delMock: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: getRequestUserMock,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("@/lib/media-store", () => ({
  listMedia: listMediaMock,
  listMediaByOwner: listMediaByOwnerMock,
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

function user(role: SessionUser["role"], id = `${role}-1`): SessionUser {
  return {
    id,
    email: `${role}@example.com`,
    name: role,
    nickname: null,
    image: null,
    role,
  };
}

function postRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request("http://x/api/media", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function deleteRequest(id = "media-1", headers: Record<string, string> = {}) {
  return new Request(`http://x/api/media/${id}`, {
    method: "DELETE",
    headers,
  });
}

describe("media routes", () => {
  beforeEach(() => {
    getRequestUserMock.mockReset();
    listMediaMock.mockReset();
    listMediaByOwnerMock.mockReset();
    createMediaMock.mockReset();
    findMediaForDeletionMock.mockReset();
    deleteMediaRowMock.mockReset();
    delMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("GET /api/media", () => {
    it("returns 401 without a session and does not list", async () => {
      getRequestUserMock.mockResolvedValue(null);
      const response = await GET(new Request("http://x/api/media"));
      expect(response.status).toBe(401);
      expect(listMediaMock).not.toHaveBeenCalled();
      expect(listMediaByOwnerMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a guest and does not list", async () => {
      getRequestUserMock.mockResolvedValue(user("guest"));
      const response = await GET(new Request("http://x/api/media"));
      expect(response.status).toBe(403);
      expect(listMediaMock).not.toHaveBeenCalled();
      expect(listMediaByOwnerMock).not.toHaveBeenCalled();
    });

    it("returns own items for a member", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      listMediaByOwnerMock.mockResolvedValue([sampleItem]);
      const response = await GET(new Request("http://x/api/media"));
      expect(response.status).toBe(200);
      expect(listMediaByOwnerMock).toHaveBeenCalledWith("member-1");
      expect(listMediaMock).not.toHaveBeenCalled();
      expect(await response.json()).toEqual({ items: [sampleItem] });
    });

    it("returns all items for an admin", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      listMediaMock.mockResolvedValue([sampleItem]);
      const response = await GET(new Request("http://x/api/media"));
      expect(response.status).toBe(200);
      expect(listMediaMock).toHaveBeenCalled();
      expect(listMediaByOwnerMock).not.toHaveBeenCalled();
      expect(await response.json()).toEqual({ items: [sampleItem] });
    });
  });

  describe("POST /api/media", () => {
    const input = {
      blobUrl: "https://blob.example/memories/member-1/photo.jpg",
      pathname: "memories/member-1/photo.jpg",
      contentType: "image/jpeg",
      size: 2048,
      width: 1200,
      height: 800,
      caption: "A caption",
      location: "Liverpool",
      takenAt: "2026-01-15",
    };

    it("returns 401 without a session and does not create", async () => {
      getRequestUserMock.mockResolvedValue(null);
      const response = await POST(postRequest(input));
      expect(response.status).toBe(401);
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a guest and does not create", async () => {
      getRequestUserMock.mockResolvedValue(user("guest"));
      const response = await POST(postRequest(input));
      expect(response.status).toBe(403);
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("rejects invalid contentType, oversized size, and impossible dates", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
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
        const response = await POST(postRequest(body));
        expect(response.status).toBe(400);
      }
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("rejects malformed JSON", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const response = await POST(
        new Request("http://x/api/media", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{not json",
        }),
      );
      expect(response.status).toBe(400);
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("creates with the session owner and ignores a client-supplied ownerId", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      createMediaMock.mockResolvedValue(sampleItem);

      const response = await POST(
        postRequest({ ...input, ownerId: "spoofed" }),
      );

      expect(response.status).toBe(201);
      expect(createMediaMock).toHaveBeenCalledWith(input, "member-1");
      expect(await response.json()).toEqual({ item: sampleItem });
    });

    it("rejects a pathname owned by another user", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const response = await POST(
        postRequest({
          ...input,
          blobUrl: "https://blob.example/memories/other/photo.jpg",
          pathname: "memories/other/photo.jpg",
        }),
      );

      expect(response.status).toBe(403);
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("rejects a poster pathname owned by another user", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const response = await POST(
        postRequest({
          ...input,
          posterUrl: "https://blob.example/posters/other/poster.jpg",
          posterPathname: "posters/other/poster.jpg",
        }),
      );

      expect(response.status).toBe(403);
      expect(createMediaMock).not.toHaveBeenCalled();
    });

    it("accepts a member's own media and poster paths", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      createMediaMock.mockResolvedValue(sampleItem);
      const ownedInput = {
        ...input,
        posterUrl: "https://blob.example/posters/member-1/poster.jpg",
        posterPathname: "posters/member-1/poster.jpg",
      };

      const response = await POST(postRequest(ownedInput));

      expect(response.status).toBe(201);
      expect(createMediaMock).toHaveBeenCalledWith(ownedInput, "member-1");
    });

    it("accepts an admin's own media and poster paths", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      createMediaMock.mockResolvedValue(sampleItem);
      const ownedInput = {
        ...input,
        blobUrl: "https://blob.example/memories/admin-1/photo.jpg",
        pathname: "memories/admin-1/photo.jpg",
        posterUrl: "https://blob.example/posters/admin-1/poster.jpg",
        posterPathname: "posters/admin-1/poster.jpg",
      };

      const response = await POST(postRequest(ownedInput));

      expect(response.status).toBe(201);
      expect(createMediaMock).toHaveBeenCalledWith(ownedInput, "admin-1");
    });
  });

  describe("DELETE /api/media/[id]", () => {
    const params = { params: Promise.resolve({ id: "media-1" }) };

    it("returns 401 without a session", async () => {
      getRequestUserMock.mockResolvedValue(null);
      const response = await DELETE(deleteRequest(), params);
      expect(response.status).toBe(401);
      expect(findMediaForDeletionMock).not.toHaveBeenCalled();
      expect(delMock).not.toHaveBeenCalled();
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });

    it("returns 403 for a guest", async () => {
      getRequestUserMock.mockResolvedValue(user("guest"));
      const response = await DELETE(deleteRequest(), params);
      expect(response.status).toBe(403);
      expect(findMediaForDeletionMock).not.toHaveBeenCalled();
      expect(delMock).not.toHaveBeenCalled();
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });

    it("returns 404 when missing", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findMediaForDeletionMock.mockResolvedValue(null);
      const response = await DELETE(deleteRequest("missing"), {
        params: Promise.resolve({ id: "missing" }),
      });
      expect(response.status).toBe(404);
      expect(delMock).not.toHaveBeenCalled();
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });

    it("lets a member delete their own media", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      const calls: string[] = [];
      findMediaForDeletionMock.mockResolvedValue({
        id: "media-1",
        pathname: "memories/v.mp4",
        posterPathname: "posters/v.jpg",
        ownerId: "member-1",
      });
      delMock.mockImplementation(async () => {
        calls.push("del");
      });
      deleteMediaRowMock.mockImplementation(async () => {
        calls.push("deleteMediaRow");
      });

      const response = await DELETE(deleteRequest(), params);

      expect(response.status).toBe(204);
      expect(delMock).toHaveBeenCalledWith(["memories/v.mp4", "posters/v.jpg"]);
      expect(deleteMediaRowMock).toHaveBeenCalledWith("media-1");
      expect(calls).toEqual(["del", "deleteMediaRow"]);
    });

    it("returns 403 when a member deletes another member's media", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      findMediaForDeletionMock.mockResolvedValue({
        id: "media-1",
        pathname: "memories/v.mp4",
        posterPathname: null,
        ownerId: "other",
      });

      const response = await DELETE(deleteRequest(), params);

      expect(response.status).toBe(403);
      expect(delMock).not.toHaveBeenCalled();
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });

    it("returns 403 when a member deletes legacy ownerless media", async () => {
      getRequestUserMock.mockResolvedValue(user("member"));
      findMediaForDeletionMock.mockResolvedValue({
        id: "media-1",
        pathname: "memories/v.mp4",
        posterPathname: null,
        ownerId: null,
      });

      const response = await DELETE(deleteRequest(), params);

      expect(response.status).toBe(403);
      expect(delMock).not.toHaveBeenCalled();
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });

    it("lets an admin delete any media", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findMediaForDeletionMock.mockResolvedValue({
        id: "media-1",
        pathname: "memories/v.mp4",
        posterPathname: null,
        ownerId: "member-1",
      });

      const response = await DELETE(deleteRequest(), params);

      expect(response.status).toBe(204);
      expect(delMock).toHaveBeenCalledWith(["memories/v.mp4"]);
      expect(deleteMediaRowMock).toHaveBeenCalledWith("media-1");
    });

    it("returns 500 and keeps row when blob delete fails", async () => {
      getRequestUserMock.mockResolvedValue(user("admin"));
      findMediaForDeletionMock.mockResolvedValue({
        id: "media-1",
        pathname: "memories/v.mp4",
        posterPathname: null,
        ownerId: null,
      });
      delMock.mockRejectedValue(new Error("blob delete failed"));

      const response = await DELETE(deleteRequest(), params);

      expect(response.status).toBe(500);
      expect(delMock).toHaveBeenCalledWith(["memories/v.mp4"]);
      expect(deleteMediaRowMock).not.toHaveBeenCalled();
    });
  });
});
