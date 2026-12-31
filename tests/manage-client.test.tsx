// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GalleryMedia } from "@/lib/media";

const { uploadMock, captureMock, captureFromUrlMock } = vi.hoisted(() => ({
  uploadMock: vi.fn(),
  captureMock: vi.fn(),
  captureFromUrlMock: vi.fn(),
}));

vi.mock("@vercel/blob/client", () => ({
  upload: uploadMock,
}));

vi.mock("@/app/manage/capture-video-poster", () => ({
  captureVideoMetadata: captureMock,
  captureVideoPosterFromUrl: captureFromUrlMock,
}));

import { ManageClient } from "@/app/manage/manage-client";

function makeMedia(overrides: Partial<GalleryMedia>): GalleryMedia {
  return {
    id: "m1",
    type: "photo",
    url: "https://example.public.blob.vercel-storage.com/photo.jpg",
    posterUrl: null,
    width: 1200,
    height: 900,
    caption: "A memory",
    location: null,
    event: null,
    takenAt: "2026-08-14",
    durationSeconds: null,
    size: 100,
    createdAt: "2026-08-14T10:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type FetchHandler = (
  method: string,
  url: string,
  body: unknown,
) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    return handler(method, url, body);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

function makeUploadResult(pathname: string, contentType: string) {
  return {
    url: `https://example.public.blob.vercel-storage.com/${pathname}`,
    downloadUrl: `https://example.public.blob.vercel-storage.com/${pathname}?download=1`,
    pathname,
    contentType,
    contentDisposition: `inline; filename="${pathname}"`,
  };
}

function getPostMediaBodies(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls
    .filter(([input, init]) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method ?? "GET").toUpperCase();
      return method === "POST" && url === "/api/media";
    })
    .map(([, init]) => JSON.parse(String(init?.body)));
}

beforeEach(() => {
  uploadMock.mockReset();
  captureMock.mockReset();
  captureFromUrlMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ManageClient", () => {
  it("does not expose the hidden admin route in the manage UI", () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [] });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<ManageClient userId="member-1" />);
    expect(screen.queryByRole("link", { name: "Manage users" })).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    expect(document.querySelector('a[href="/admin/users"]')).toBeNull();
  });

  it("loads existing media on mount and renders delete buttons", async () => {
    const media = [
      makeMedia({ id: "m1", caption: "Existing photo" }),
      makeMedia({ id: "m2", type: "video", caption: "Existing video" }),
    ];
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: media });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<ManageClient userId="member-1" />);

    expect(await screen.findByText("Existing photo")).toBeTruthy();
    expect(screen.getByText("Existing video")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Delete Existing photo" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Delete Existing video" }),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/media" &&
          (init?.method ?? "GET").toUpperCase() === "GET",
      ),
    ).toBe(true);
  });

  it("uploads a batch of photos with shared date/location/event and per-file captions", async () => {
    const user = userEvent.setup();
    let nextId = 0;
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [] });
      }
      if (method === "POST" && url === "/api/media") {
        nextId += 1;
        const input = body as Record<string, unknown>;
        return jsonResponse(
          {
            item: makeMedia({
              id: `new-${nextId}`,
              url: String(input.blobUrl),
              caption: (input.caption as string | null) ?? null,
              location: (input.location as string | null) ?? null,
              event: (input.event as string | null) ?? null,
              takenAt: String(input.takenAt),
            }),
          },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    uploadMock.mockImplementation(
      async (pathname: string, file: File, options: { contentType?: string }) =>
        makeUploadResult(pathname, options.contentType ?? file.type),
    );

    const { container } = render(<ManageClient userId="member-1" />);
    await screen.findByLabelText("Location");

    const photoA = new File(["aaa"], "beach.jpg", { type: "image/jpeg" });
    const photoB = new File(["bbbb"], "sunset.png", { type: "image/png" });
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"]',
    );
    expect(fileInput).not.toBeNull();
    expect(fileInput?.accept).toBe("image/*,video/*");
    expect(fileInput?.multiple).toBe(true);
    await user.upload(fileInput as HTMLInputElement, [photoA, photoB]);

    await user.type(screen.getByLabelText("Location"), "Albert Dock");
    await user.type(screen.getByLabelText("Event"), "Christmas 2025");
    fireEvent.change(screen.getByLabelText("Memory date"), {
      target: { value: "2026-08-14" },
    });
    await user.type(screen.getByLabelText("Caption for beach.jpg"), "Beach day");
    await user.type(screen.getByLabelText("Caption for sunset.png"), "Sunset");

    await user.click(screen.getByRole("button", { name: /Upload 2 files/ }));

    await waitFor(() => {
      expect(uploadMock).toHaveBeenCalledTimes(2);
    });

    for (const call of uploadMock.mock.calls) {
      const [, file, options] = call;
      expect(options.access).toBe("public");
      expect(options.handleUploadUrl).toBe("/api/upload");
      expect(options.contentType).toBe(file.type);
      expect(typeof options.onUploadProgress).toBe("function");
    }
    expect(uploadMock.mock.calls[0][1]).toBe(photoA);
    expect(uploadMock.mock.calls[1][1]).toBe(photoB);
    expect(uploadMock.mock.calls[0][0]).toMatch(
      /^memories\/member-1\/.+-beach\.jpg$/,
    );

    await waitFor(() => {
      expect(getPostMediaBodies(fetchMock)).toHaveLength(2);
    });

    const bodies = getPostMediaBodies(fetchMock);
    expect(bodies.map((body) => body.takenAt)).toEqual([
      "2026-08-14",
      "2026-08-14",
    ]);
    expect(bodies.map((body) => body.location)).toEqual([
      "Albert Dock",
      "Albert Dock",
    ]);
    expect(bodies.map((body) => body.event)).toEqual([
      "Christmas 2025",
      "Christmas 2025",
    ]);
    expect(bodies.map((body) => body.caption)).toEqual([
      "Beach day",
      "Sunset",
    ]);
    expect(bodies.map((body) => body.contentType)).toEqual([
      "image/jpeg",
      "image/png",
    ]);
    expect(bodies.map((body) => body.size)).toEqual([
      photoA.size,
      photoB.size,
    ]);
  });

  it("uploads a video when poster capture returns all-null metadata", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [] });
      }
      if (method === "POST" && url === "/api/media") {
        const input = body as Record<string, unknown>;
        return jsonResponse(
          {
            item: makeMedia({
              id: "video-1",
              type: "video",
              url: String(input.blobUrl),
              caption: (input.caption as string | null) ?? null,
              takenAt: String(input.takenAt),
            }),
          },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    captureMock.mockResolvedValue({
      posterBlob: null,
      width: null,
      height: null,
      durationSeconds: null,
    });
    uploadMock.mockImplementation(async (pathname: string, file: File) =>
      makeUploadResult(pathname, file.type),
    );

    const { container } = render(<ManageClient userId="member-1" />);
    await screen.findByLabelText("Location");

    const video = new File(["video-bytes"], "clip.mp4", { type: "video/mp4" });
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"]',
    );
    await user.upload(fileInput as HTMLInputElement, video);
    await user.click(screen.getByRole("button", { name: /Upload 1 file/ }));

    await waitFor(() => {
      expect(getPostMediaBodies(fetchMock)).toHaveLength(1);
    });

    expect(captureMock).toHaveBeenCalledWith(video);
    expect(uploadMock).toHaveBeenCalledTimes(1);

    const [body] = getPostMediaBodies(fetchMock);
    expect(body.contentType).toBe("video/mp4");
    expect(body.posterUrl ?? null).toBeNull();
    expect(body.posterPathname ?? null).toBeNull();
    expect(body.durationSeconds).toBeNull();
    expect(body.width).toBeNull();
    expect(body.height).toBeNull();
  });

  it("uploads a video poster and rounds fractional duration in the payload", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [] });
      }
      if (method === "POST" && url === "/api/media") {
        const input = body as Record<string, unknown>;
        return jsonResponse(
          {
            item: makeMedia({
              id: "video-1",
              type: "video",
              url: String(input.blobUrl),
              posterUrl: (input.posterUrl as string | null) ?? null,
              caption: (input.caption as string | null) ?? null,
              takenAt: String(input.takenAt),
            }),
          },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    const posterBlob = new Blob(["poster"], { type: "image/jpeg" });
    captureMock.mockResolvedValue({
      posterBlob,
      width: 1280,
      height: 720,
      durationSeconds: 12.6,
    });
    uploadMock.mockImplementation(
      async (pathname: string, file: Blob, options: { contentType?: string }) =>
        makeUploadResult(pathname, options.contentType ?? file.type),
    );

    const { container } = render(<ManageClient userId="member-1" />);
    await screen.findByLabelText("Location");

    const video = new File(["video-bytes"], "clip.mp4", { type: "video/mp4" });
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"]',
    );
    await user.upload(fileInput as HTMLInputElement, video);
    await user.click(screen.getByRole("button", { name: /Upload 1 file/ }));

    await waitFor(() => {
      expect(getPostMediaBodies(fetchMock)).toHaveLength(1);
    });

    expect(captureMock).toHaveBeenCalledWith(video);
    expect(uploadMock).toHaveBeenCalledTimes(2);
    const [videoCall, posterCall] = uploadMock.mock.calls;
    expect(videoCall[1]).toBe(video);
    expect(posterCall[0]).toMatch(/^posters\/member-1\/.+\.jpg$/);
    expect(posterCall[1]).toBe(posterBlob);
    expect(posterCall[2].contentType).toBe("image/jpeg");

    const [body] = getPostMediaBodies(fetchMock);
    expect(body.contentType).toBe("video/mp4");
    expect(body.durationSeconds).toBe(13);
    expect(body.width).toBe(1280);
    expect(body.height).toBe(720);
    expect(body.posterUrl).toBe(
      makeUploadResult(posterCall[0], "image/jpeg").url,
    );
    expect(body.posterPathname).toBe(posterCall[0]);
  });

  it("does not re-upload already uploaded files and lets uploaded rows be removed", async () => {
    const user = userEvent.setup();
    let nextId = 0;
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [] });
      }
      if (method === "POST" && url === "/api/media") {
        nextId += 1;
        const input = body as Record<string, unknown>;
        return jsonResponse(
          {
            item: makeMedia({
              id: `new-${nextId}`,
              url: String(input.blobUrl),
              caption: (input.caption as string | null) ?? null,
              takenAt: String(input.takenAt),
            }),
          },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    uploadMock.mockImplementation(
      async (pathname: string, file: File, options: { contentType?: string }) =>
        makeUploadResult(pathname, options.contentType ?? file.type),
    );

    const { container } = render(<ManageClient userId="member-1" />);
    await screen.findByLabelText("Location");

    const photo = new File(["aaa"], "beach.jpg", { type: "image/jpeg" });
    const fileInput = container.querySelector<HTMLInputElement>(
      'input[type="file"]',
    );
    await user.upload(fileInput as HTMLInputElement, photo);
    await user.click(screen.getByRole("button", { name: /Upload 1 file/ }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "All uploaded" })).toBeTruthy();
    });
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(getPostMediaBodies(fetchMock)).toHaveLength(1);

    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(uploadMock).toHaveBeenCalledTimes(1);
    expect(getPostMediaBodies(fetchMock)).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("beach.jpg")).toBeNull();
  });

  it("generates and saves a poster for a video without one", async () => {
    const user = userEvent.setup();
    const video = makeMedia({
      id: "v1",
      type: "video",
      url: "https://example.public.blob.vercel-storage.com/clip.mp4",
      posterUrl: null,
      caption: "Clip without poster",
    });
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [video] });
      }
      if (method === "POST" && url === "/api/media/v1/poster") {
        const input = body as Record<string, unknown>;
        return jsonResponse({
          item: { ...video, posterUrl: String(input.posterUrl) },
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });
    captureFromUrlMock.mockResolvedValue(
      new Blob(["poster"], { type: "image/jpeg" }),
    );
    uploadMock.mockImplementation(
      async (pathname: string, file: File, options: { contentType?: string }) =>
        makeUploadResult(pathname, options.contentType ?? file.type),
    );

    render(<ManageClient userId="member-1" />);
    const button = await screen.findByRole("button", {
      name: "Generate thumbnail",
    });
    await user.click(button);

    await waitFor(() => {
      expect(uploadMock).toHaveBeenCalledTimes(1);
    });
    const [pathname, blob, options] = uploadMock.mock.calls[0];
    expect(pathname).toMatch(/^posters\/member-1\/.+\.jpg$/);
    expect(blob).toBeInstanceOf(Blob);
    expect(options).toMatchObject({
      access: "public",
      handleUploadUrl: "/api/upload",
      contentType: "image/jpeg",
    });
    expect(captureFromUrlMock).toHaveBeenCalledWith(video.url);

    const posterBodies = fetchMock.mock.calls
      .filter(([input, init]) => {
        const url = typeof input === "string" ? input : input.toString();
        return (
          url === "/api/media/v1/poster" &&
          (init?.method ?? "GET").toUpperCase() === "POST"
        );
      })
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(posterBodies).toEqual([
      {
        posterUrl: `https://example.public.blob.vercel-storage.com/${pathname}`,
        posterPathname: pathname,
      },
    ]);
  });

  it("shows an error when poster generation fails", async () => {
    const user = userEvent.setup();
    const video = makeMedia({
      id: "v1",
      type: "video",
      url: "https://example.public.blob.vercel-storage.com/clip.mp4",
      posterUrl: null,
      caption: "Clip without poster",
    });
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({ items: [video] });
      }
      return jsonResponse({ error: "not found" }, 404);
    });
    captureFromUrlMock.mockResolvedValue(null);

    render(<ManageClient userId="member-1" />);
    await user.click(
      await screen.findByRole("button", { name: "Generate thumbnail" }),
    );

    expect(
      await screen.findByText("Could not capture a thumbnail for this video."),
    ).toBeTruthy();
    expect(uploadMock).not.toHaveBeenCalled();
  });

  it("confirms before deleting media and removes it from the list", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/media") {
        return jsonResponse({
          items: [makeMedia({ id: "m1", caption: "Delete me" })],
        });
      }
      if (method === "DELETE" && url === "/api/media/m1") {
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    const deleteCalls = () =>
      fetchMock.mock.calls.filter(
        ([input, init]) =>
          String(input) === "/api/media/m1" &&
          (init?.method ?? "GET").toUpperCase() === "DELETE",
      ).length;

    render(<ManageClient userId="member-1" />);

    const deleteButton = await screen.findByRole("button", {
      name: "Delete Delete me",
    });
    await user.click(deleteButton);

    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Delete this memory?")).toBeTruthy();
    expect(deleteCalls()).toBe(0);

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deleteCalls()).toBe(0);

    await user.click(deleteButton);
    dialog = screen.getByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Delete memory" }),
    );

    await waitFor(() => {
      expect(screen.queryByText("Delete me")).toBeNull();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deleteCalls()).toBe(1);
  });
});
