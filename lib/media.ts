import { z } from "zod";

export type MediaKind = "photo" | "video";

export type GalleryMedia = {
  id: string;
  type: MediaKind;
  url: string;
  posterUrl: string | null;
  width: number | null;
  height: number | null;
  caption: string | null;
  location: string | null;
  event: string | null;
  takenAt: string;
  durationSeconds: number | null;
  size: number;
  createdAt: string;
};

export type DateGroup = {
  date: string;
  locations: string[];
  events: string[];
  items: GalleryMedia[];
};

export type CreateMediaInput = {
  blobUrl: string;
  pathname: string;
  contentType: string;
  size: number;
  width?: number | null;
  height?: number | null;
  caption?: string | null;
  location?: string | null;
  event?: string | null;
  takenAt: string;
  posterUrl?: string | null;
  posterPathname?: string | null;
  durationSeconds?: number | null;
};

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export function getMediaKind(contentType: string): MediaKind | null {
  const normalized = contentType.toLowerCase();
  if (normalized.startsWith("image/")) return "photo";
  if (normalized.startsWith("video/")) return "video";
  return null;
}

export function isAllowedUpload(contentType: string, size: number): boolean {
  return (
    getMediaKind(contentType) !== null &&
    Number.isFinite(size) &&
    size > 0 &&
    size <= MAX_UPLOAD_BYTES
  );
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return false;
  return date.toISOString().slice(0, 10) === value;
}

export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
}

function cleanLabels(labels: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const label of labels) {
    const trimmed = label.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function formatLocationLabel(locations: string[]): string {
  return cleanLabels(locations).join(" · ");
}

export function formatEventLabel(events: string[]): string {
  return cleanLabels(events).join(" · ");
}

export function groupMediaByDate(items: GalleryMedia[]): DateGroup[] {
  const byDate = new Map<string, GalleryMedia[]>();
  for (const item of items) {
    const bucket = byDate.get(item.takenAt);
    if (bucket) {
      bucket.push(item);
    } else {
      byDate.set(item.takenAt, [item]);
    }
  }

  const compareCreatedAtDesc = (a: GalleryMedia, b: GalleryMedia) => {
    const aTime = Date.parse(a.createdAt);
    const bTime = Date.parse(b.createdAt);
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime) && aTime !== bTime) {
      return bTime - aTime;
    }
    return b.createdAt.localeCompare(a.createdAt);
  };

  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, groupItems]) => {
      const sortedItems = [...groupItems].sort(compareCreatedAtDesc);
      const locations = cleanLabels(
        sortedItems.map((item) => item.location ?? ""),
      );
      const events = cleanLabels(sortedItems.map((item) => item.event ?? ""));
      return { date, locations, events, items: sortedItems };
    });
}

export const createMediaSchema = z.object({
  blobUrl: z.string().url(),
  pathname: z.string().trim().min(1),
  contentType: z.string().refine((value) => getMediaKind(value) !== null, {
    message: "Unsupported media content type",
  }),
  size: z.number().finite().positive().max(MAX_UPLOAD_BYTES),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  caption: z.string().max(500).nullable().optional(),
  location: z.string().max(120).nullable().optional(),
  event: z.string().max(120).nullable().optional(),
  takenAt: z.string().refine(isValidIsoDate, {
    message: "takenAt must be a valid YYYY-MM-DD date",
  }),
  posterUrl: z.string().url().nullable().optional(),
  posterPathname: z.string().trim().min(1).nullable().optional(),
  durationSeconds: z.number().int().finite().nonnegative().nullable().optional(),
}) satisfies z.ZodType<CreateMediaInput>;
