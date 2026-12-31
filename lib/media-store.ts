import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { media, type MediaRow } from "@/db/schema";
import { getMediaKind, type CreateMediaInput, type GalleryMedia } from "@/lib/media";

function trimOrNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function toGalleryMedia(row: MediaRow): GalleryMedia {
  return {
    id: row.id,
    type: getMediaKind(row.contentType) ?? "photo",
    url: row.blobUrl,
    posterUrl: row.posterUrl ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
    caption: row.caption ?? null,
    location: row.location ?? null,
    event: row.event ?? null,
    takenAt: row.takenAt,
    durationSeconds: row.durationSeconds ?? null,
    size: row.size,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listMedia(): Promise<GalleryMedia[]> {
  const rows = await getDb()
    .select()
    .from(media)
    .orderBy(desc(media.takenAt), desc(media.createdAt));
  return rows.map(toGalleryMedia);
}

export async function listMediaByOwner(ownerId: string): Promise<GalleryMedia[]> {
  const rows = await getDb()
    .select()
    .from(media)
    .where(eq(media.ownerId, ownerId))
    .orderBy(desc(media.takenAt), desc(media.createdAt));
  return rows.map(toGalleryMedia);
}

export async function createMedia(
  input: CreateMediaInput,
  ownerId: string,
): Promise<GalleryMedia> {
  const [row] = await getDb()
    .insert(media)
    .values({
      ownerId,
      blobUrl: input.blobUrl,
      pathname: input.pathname,
      contentType: input.contentType,
      size: input.size,
      width: input.width ?? null,
      height: input.height ?? null,
      caption: trimOrNull(input.caption),
      location: trimOrNull(input.location),
      event: trimOrNull(input.event),
      posterUrl: input.posterUrl ?? null,
      posterPathname: input.posterPathname ?? null,
      durationSeconds: input.durationSeconds ?? null,
      takenAt: input.takenAt,
    })
    .returning();
  return toGalleryMedia(row);
}

export async function findMediaForDeletion(
  id: string,
): Promise<{
  id: string;
  pathname: string;
  posterPathname: string | null;
  ownerId: string | null;
} | null> {
  const [row] = await getDb()
    .select({
      id: media.id,
      pathname: media.pathname,
      posterPathname: media.posterPathname,
      ownerId: media.ownerId,
    })
    .from(media)
    .where(eq(media.id, id));
  return row ?? null;
}

export async function updateMediaPoster(
  id: string,
  poster: { posterUrl: string; posterPathname: string },
): Promise<GalleryMedia | null> {
  const [row] = await getDb()
    .update(media)
    .set({
      posterUrl: poster.posterUrl,
      posterPathname: poster.posterPathname,
    })
    .where(eq(media.id, id))
    .returning();
  return row ? toGalleryMedia(row) : null;
}

export async function deleteMediaRow(id: string): Promise<void> {
  await getDb().delete(media).where(eq(media.id, id));
}
