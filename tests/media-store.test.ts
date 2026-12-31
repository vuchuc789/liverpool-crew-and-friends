import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { media } from "@/db/schema";
import { toGalleryMedia } from "@/lib/media-store";

const baseRow = {
  id: "m1",
  blobUrl: "https://x.public.blob.vercel-storage.com/a.jpg",
  pathname: "memories/a.jpg",
  contentType: "image/jpeg",
  size: 123,
  width: 900,
  height: 1200,
  caption: "Dock",
  location: "Albert Dock",
  event: "Christmas 2025",
  posterUrl: null,
  posterPathname: null,
  durationSeconds: null,
  takenAt: "2026-08-14",
  createdAt: new Date("2026-08-15T10:00:00.000Z"),
  ownerId: null,
};

describe("media store", () => {
  it("defines all media columns", () => {
    expect(Object.keys(getTableColumns(media)).sort()).toEqual([
      "blobUrl",
      "caption",
      "contentType",
      "createdAt",
      "durationSeconds",
      "event",
      "height",
      "id",
      "location",
      "ownerId",
      "pathname",
      "posterPathname",
      "posterUrl",
      "size",
      "takenAt",
      "width",
    ]);
  });

  it("maps photo and video rows to GalleryMedia", () => {
    expect(toGalleryMedia(baseRow)).toEqual({
      id: "m1",
      type: "photo",
      url: "https://x.public.blob.vercel-storage.com/a.jpg",
      posterUrl: null,
      width: 900,
      height: 1200,
      caption: "Dock",
      location: "Albert Dock",
      event: "Christmas 2025",
      takenAt: "2026-08-14",
      durationSeconds: null,
      size: 123,
      createdAt: "2026-08-15T10:00:00.000Z",
    });
    const video = toGalleryMedia({
      ...baseRow,
      id: "v1",
      contentType: "video/mp4",
      posterUrl: "https://x/poster.jpg",
      posterPathname: "posters/p.jpg",
      durationSeconds: 10,
    });
    expect(video.type).toBe("video");
    expect(video.posterUrl).toBe("https://x/poster.jpg");
    expect(video.durationSeconds).toBe(10);
  });
});
