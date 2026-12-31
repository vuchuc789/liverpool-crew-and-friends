import { describe, expect, it } from "vitest";
import {
  MAX_UPLOAD_BYTES,
  createMediaSchema,
  formatDuration,
  formatEventLabel,
  formatLocationLabel,
  getMediaKind,
  groupMediaByDate,
  isAllowedUpload,
  isValidIsoDate,
  type GalleryMedia,
} from "@/lib/media";

function media(overrides: Partial<GalleryMedia>): GalleryMedia {
  return {
    id: "m1", type: "photo", url: "https://x/public/a.jpg", posterUrl: null,
    width: 100, height: 100, caption: "c", location: null, event: null,
    takenAt: "2026-08-14", durationSeconds: null, size: 10,
    createdAt: "2026-08-14T10:00:00.000Z", ...overrides,
  };
}

describe("media domain", () => {
  it("detects photo/video MIME types", () => {
    expect(getMediaKind("image/jpeg")).toBe("photo");
    expect(getMediaKind("video/mp4")).toBe("video");
    expect(getMediaKind("application/pdf")).toBeNull();
    expect(getMediaKind("")).toBeNull();
  });

  it("enforces type and 100 MB limit inclusively", () => {
    expect(isAllowedUpload("image/jpeg", MAX_UPLOAD_BYTES)).toBe(true);
    expect(isAllowedUpload("image/jpeg", MAX_UPLOAD_BYTES + 1)).toBe(false);
    expect(isAllowedUpload("application/pdf", 10)).toBe(false);
  });

  it("validates real calendar ISO dates", () => {
    expect(isValidIsoDate("2026-08-14")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("14/08/2026")).toBe(false);
  });

  it("formats durations and location labels", () => {
    expect(formatDuration(10)).toBe("0:10");
    expect(formatDuration(75)).toBe("1:15");
    expect(formatDuration(null)).toBeNull();
    expect(formatLocationLabel(["Albert Dock", "Pier Head"])).toBe("Albert Dock · Pier Head");
    expect(formatLocationLabel(["", "  "])).toBe("");
    expect(formatEventLabel(["Christmas 2025", "Christmas 2025", " "])).toBe("Christmas 2025");
    expect(formatEventLabel([])).toBe("");
  });

  it("groups by date newest first with distinct non-empty locations", () => {
    const groups = groupMediaByDate([
      media({ id: "a", takenAt: "2026-06-21", location: "Sefton Park", createdAt: "2026-06-22T10:00:00.000Z" }),
      media({ id: "b", takenAt: "2026-08-14", location: "Albert Dock", createdAt: "2026-08-14T10:00:00.000Z" }),
      media({ id: "c", takenAt: "2026-08-14", location: "Pier Head", createdAt: "2026-08-15T10:00:00.000Z" }),
      media({ id: "d", takenAt: "2026-08-14", location: "Albert Dock", createdAt: "2026-08-16T10:00:00.000Z" }),
      media({ id: "e", takenAt: "2026-08-14", location: null }),
    ]);
    expect(groups.map((g) => g.date)).toEqual(["2026-08-14", "2026-06-21"]);
    expect(groups[0].locations).toEqual(["Albert Dock", "Pier Head"]);
    expect(groups[0].items.map((i) => i.id).slice(0, 3)).toEqual(["d", "c", "b"]);
  });

  it("groups distinct non-empty events per date", () => {
    const groups = groupMediaByDate([
      media({ id: "a", takenAt: "2025-12-25", event: "Christmas 2025" }),
      media({ id: "b", takenAt: "2025-12-25", event: "Christmas 2025" }),
      media({ id: "c", takenAt: "2025-12-25", event: " " }),
      media({ id: "d", takenAt: "2025-12-25", event: "Boxing Day Eve" }),
    ]);
    expect(groups[0].events).toEqual(["Christmas 2025", "Boxing Day Eve"]);
  });

  it("rejects invalid create metadata", () => {
    const base = {
      blobUrl: "https://x.public.blob.vercel-storage.com/a.jpg",
      pathname: "memories/a.jpg", contentType: "image/jpeg", size: 10,
      takenAt: "2026-08-14",
    };
    expect(createMediaSchema.safeParse(base).success).toBe(true);
    expect(createMediaSchema.safeParse({ ...base, blobUrl: "not-a-url" }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, contentType: "application/pdf" }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, size: MAX_UPLOAD_BYTES + 1 }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, takenAt: "2026-02-30" }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, durationSeconds: 10 }).success).toBe(true);
    expect(createMediaSchema.safeParse({ ...base, durationSeconds: 10.5 }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, durationSeconds: -1 }).success).toBe(false);
    expect(createMediaSchema.safeParse({ ...base, event: "Christmas 2025" }).success).toBe(true);
    expect(createMediaSchema.safeParse({ ...base, event: "x".repeat(121) }).success).toBe(false);
  });
});
