import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

const {
  getRequestUserMock,
  findMediaForDeletionMock,
  updateMediaPosterMock,
  delMock,
} = vi.hoisted(() => ({
  getRequestUserMock: vi.fn(),
  findMediaForDeletionMock: vi.fn(),
  updateMediaPosterMock: vi.fn(),
  delMock: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: getRequestUserMock,
}));

vi.mock("@/lib/media-store", () => ({
  findMediaForDeletion: findMediaForDeletionMock,
  updateMediaPoster: updateMediaPosterMock,
}));

vi.mock("@vercel/blob", () => ({
  del: delMock,
}));

import { PATCH, POST } from "@/app/api/media/[id]/poster/route";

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

const record = {
  id: "m1",
  pathname: "memories/member-1/video.mp4",
  posterPathname: "posters/member-1/old.jpg",
  ownerId: "member-1",
};

const updatedItem = {
  id: "m1",
  type: "video",
  url: "https://blob.example/memories/member-1/video.mp4",
  posterUrl: "https://blob.example/posters/member-1/new.jpg",
  width: null,
  height: null,
  caption: null,
  location: null,
  event: null,
  takenAt: "2026-01-15",
  durationSeconds: null,
  size: 100,
  createdAt: "2026-01-15T12:00:00.000Z",
};

function posterRequest(
  body: unknown,
  method: "POST" | "PATCH" = "POST",
) {
  return new Request("http://x/api/media/m1/poster", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ id: "m1" }) };

beforeEach(() => {
  getRequestUserMock.mockReset();
  findMediaForDeletionMock.mockReset();
  updateMediaPosterMock.mockReset();
  delMock.mockReset();
  findMediaForDeletionMock.mockResolvedValue(record);
  updateMediaPosterMock.mockResolvedValue(updatedItem);
  delMock.mockResolvedValue(undefined);
});

describe("POST/PATCH /api/media/[id]/poster", () => {
  it("rejects signed-out and guest requests", async () => {
    getRequestUserMock.mockResolvedValue(null);
    expect((await POST(posterRequest({}), context)).status).toBe(401);

    getRequestUserMock.mockResolvedValue(user("guest"));
    expect(
      (
        await POST(
          posterRequest({
            posterUrl: "https://blob.example/p.jpg",
            posterPathname: "posters/guest-1/p.jpg",
          }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(updateMediaPosterMock).not.toHaveBeenCalled();
  });

  it("validates the request body and missing media", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    expect(
      (
        await POST(
          posterRequest({ posterUrl: "bad", posterPathname: "x" }),
          context,
        )
      ).status,
    ).toBe(400);

    findMediaForDeletionMock.mockResolvedValue(null);
    expect(
      (
        await POST(
          posterRequest({
            posterUrl: "https://blob.example/p.jpg",
            posterPathname: "posters/member-1/p.jpg",
          }),
          context,
        )
      ).status,
    ).toBe(404);
  });

  it("forbids members from updating another member's video or another user's poster path", async () => {
    getRequestUserMock.mockResolvedValue(user("member", "member-2"));
    expect(
      (
        await POST(
          posterRequest({
            posterUrl: "https://blob.example/p.jpg",
            posterPathname: "posters/member-2/p.jpg",
          }),
          context,
        )
      ).status,
    ).toBe(403);

    getRequestUserMock.mockResolvedValue(user("member"));
    expect(
      (
        await POST(
          posterRequest({
            posterUrl: "https://blob.example/p.jpg",
            posterPathname: "posters/member-2/p.jpg",
          }),
          context,
        )
      ).status,
    ).toBe(403);
    expect(updateMediaPosterMock).not.toHaveBeenCalled();
  });

  it("lets a member update their own video and deletes the old poster", async () => {
    getRequestUserMock.mockResolvedValue(user("member"));
    const response = await POST(
      posterRequest({
        posterUrl: "https://blob.example/posters/member-1/new.jpg",
        posterPathname: "posters/member-1/new.jpg",
      }),
      context,
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ item: updatedItem });
    expect(updateMediaPosterMock).toHaveBeenCalledWith("m1", {
      posterUrl: "https://blob.example/posters/member-1/new.jpg",
      posterPathname: "posters/member-1/new.jpg",
    });
    expect(delMock).toHaveBeenCalledWith("posters/member-1/old.jpg");
  });

  it("lets an admin update another member's video using the admin's poster path", async () => {
    getRequestUserMock.mockResolvedValue(user("admin"));
    const response = await PATCH(
      posterRequest(
        {
          posterUrl: "https://blob.example/posters/admin-1/new.jpg",
          posterPathname: "posters/admin-1/new.jpg",
        },
        "PATCH",
      ),
      context,
    );
    expect(response.status).toBe(200);
    expect(updateMediaPosterMock).toHaveBeenCalledWith("m1", {
      posterUrl: "https://blob.example/posters/admin-1/new.jpg",
      posterPathname: "posters/admin-1/new.jpg",
    });
  });
});
