"use client";

import { upload } from "@vercel/blob/client";
import Image from "next/image";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
  type JSX,
} from "react";
import {
  getMediaKind,
  type CreateMediaInput,
  type GalleryMedia,
} from "@/lib/media";
import { mediaPathPrefix, posterPathPrefix } from "@/lib/upload-paths";
import {
  captureVideoMetadata,
  captureVideoPosterFromUrl,
} from "./capture-video-poster";

type ManageClientProps = {
  userId: string;
};

type SelectedFile = {
  id: string;
  file: File;
  caption: string;
  status: "ready" | "uploading" | "uploaded" | "error";
  progress: number;
  error: string | null;
};

function subscribeToNothing() {
  return () => {};
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "file";
}

async function readError(response: Response, fallback: string) {
  try {
    const data: unknown = await response.json();
    if (
      data &&
      typeof data === "object" &&
      "error" in data &&
      typeof (data as { error?: unknown }).error === "string"
    ) {
      return (data as { error: string }).error;
    }
  } catch {
    // Ignore parse errors and use the fallback message.
  }
  return fallback;
}

export function ManageClient({ userId }: ManageClientProps): JSX.Element {
  const [items, setItems] = useState<GalleryMedia[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<GalleryMedia | null>(null);
  const [generatingPosterId, setGeneratingPosterId] = useState<string | null>(
    null,
  );

  const today = useSyncExternalStore(
    subscribeToNothing,
    getTodayIsoDate,
    () => "",
  );
  const [takenAtOverride, setTakenAt] = useState<string | null>(null);
  const takenAt = takenAtOverride ?? today;
  const [location, setLocation] = useState("");
  const [event, setEvent] = useState("");
  const [selectedFiles, setSelectedFiles] = useState<SelectedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileIdRef = useRef(0);

  useEffect(() => {
    let cancelled = false;

    async function loadMedia() {
      setLoadingMedia(true);
      setMediaError(null);
      try {
        const response = await fetch("/api/media");
        if (!response.ok) {
          throw new Error("Failed to load media");
        }
        const data = (await response.json()) as { items?: GalleryMedia[] };
        if (!cancelled) {
          setItems(Array.isArray(data.items) ? data.items : []);
        }
      } catch (error) {
        if (!cancelled) {
          setMediaError(
            error instanceof Error ? error.message : "Failed to load media",
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingMedia(false);
        }
      }
    }

    void loadMedia();
    return () => {
      cancelled = true;
    };
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      const added = files.map((file) => {
        fileIdRef.current += 1;
        return {
          id: `file-${fileIdRef.current}`,
          file,
          caption: "",
          status: "ready" as const,
          progress: 0,
          error: null,
        };
      });
      setSelectedFiles((current) => [...current, ...added]);
    }
    event.target.value = "";
  }

  function updateSelectedFile(
    id: string,
    changes: Partial<Omit<SelectedFile, "id" | "file">>,
  ) {
    setSelectedFiles((current) =>
      current.map((entry) =>
        entry.id === id ? { ...entry, ...changes } : entry,
      ),
    );
  }

  function removeSelectedFile(id: string) {
    setSelectedFiles((current) => current.filter((entry) => entry.id !== id));
  }

  async function handleUpload(submitEvent: FormEvent<HTMLFormElement>) {
    submitEvent.preventDefault();
    const pendingFiles = selectedFiles.filter(
      (entry) => entry.status === "ready" || entry.status === "error",
    );
    if (uploading || pendingFiles.length === 0) return;

    setUploading(true);
    const batchLocation = location.trim() || null;
    const batchEvent = event.trim() || null;
    const batchTakenAt = takenAt;

    for (const entry of pendingFiles) {
      updateSelectedFile(entry.id, {
        status: "uploading",
        progress: 0,
        error: null,
      });

      try {
        const file = entry.file;
        const videoMetadata =
          getMediaKind(file.type) === "video"
            ? await captureVideoMetadata(file)
            : null;

        const pathname = `${mediaPathPrefix(
          userId,
        )}${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
        const uploadedFile = await upload(pathname, file, {
          access: "public",
          handleUploadUrl: "/api/upload",
          contentType: file.type,
          onUploadProgress: (progressEvent) => {
            const percentage =
              typeof progressEvent.percentage === "number"
                ? Math.round(progressEvent.percentage)
                : 0;
            updateSelectedFile(entry.id, {
              status: "uploading",
              progress: Math.min(100, Math.max(0, percentage)),
            });
          },
        });

        let posterUrl: string | null = null;
        let posterPathname: string | null = null;
        if (videoMetadata?.posterBlob) {
          const posterPath = `${posterPathPrefix(
            userId,
          )}${crypto.randomUUID()}.jpg`;
          const uploadedPoster = await upload(
            posterPath,
            videoMetadata.posterBlob,
            {
              access: "public",
              handleUploadUrl: "/api/upload",
              contentType: "image/jpeg",
            },
          );
          posterUrl = uploadedPoster.url;
          posterPathname = uploadedPoster.pathname ?? posterPath;
        }

        const payload: CreateMediaInput = {
          blobUrl: uploadedFile.url,
          pathname: uploadedFile.pathname ?? pathname,
          contentType: file.type,
          size: file.size,
          width: videoMetadata?.width ?? null,
          height: videoMetadata?.height ?? null,
          caption: entry.caption.trim() || null,
          location: batchLocation,
          event: batchEvent,
          takenAt: batchTakenAt,
          posterUrl,
          posterPathname,
          durationSeconds:
            videoMetadata?.durationSeconds == null
              ? null
              : Math.round(videoMetadata.durationSeconds),
        };

        const response = await fetch("/api/media", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          throw new Error(
            await readError(response, "Failed to save media metadata"),
          );
        }

        const data = (await response.json()) as { item?: GalleryMedia };
        if (!data.item) {
          throw new Error("Media metadata response was missing an item");
        }
        const created = data.item;
        setItems((current) => [...current, created]);
        updateSelectedFile(entry.id, {
          status: "uploaded",
          progress: 100,
          error: null,
        });
      } catch (error) {
        updateSelectedFile(entry.id, {
          status: "error",
          error: error instanceof Error ? error.message : "Upload failed",
        });
      }
    }

    setUploading(false);
  }

  const pendingCount = selectedFiles.filter(
    (entry) => entry.status === "ready" || entry.status === "error",
  ).length;

  async function handleDelete(item: GalleryMedia) {
    setDeletingId(item.id);
    setMediaError(null);
    try {
      const response = await fetch(`/api/media/${item.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to delete media"));
      }
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } catch (error) {
      setMediaError(
        error instanceof Error ? error.message : "Failed to delete media",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function confirmDelete() {
    const item = pendingDelete;
    if (!item) return;
    await handleDelete(item);
    setPendingDelete(null);
  }

  async function handleGeneratePoster(item: GalleryMedia) {
    if (generatingPosterId) return;
    setGeneratingPosterId(item.id);
    setMediaError(null);
    try {
      const posterBlob = await captureVideoPosterFromUrl(item.url);
      if (!posterBlob) {
        throw new Error("Could not capture a thumbnail for this video.");
      }
      const posterPath = `${posterPathPrefix(userId)}${crypto.randomUUID()}.jpg`;
      const uploadedPoster = await upload(posterPath, posterBlob, {
        access: "public",
        handleUploadUrl: "/api/upload",
        contentType: "image/jpeg",
      });
      const response = await fetch(`/api/media/${item.id}/poster`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          posterUrl: uploadedPoster.url,
          posterPathname: uploadedPoster.pathname ?? posterPath,
        }),
      });
      if (!response.ok) {
        throw new Error(await readError(response, "Failed to save thumbnail"));
      }
      const data = (await response.json()) as { item?: GalleryMedia };
      if (!data.item) {
        throw new Error("Poster response was missing an item");
      }
      const updated = data.item;
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? updated : entry)),
      );
    } catch (error) {
      setMediaError(
        error instanceof Error ? error.message : "Failed to generate thumbnail",
      );
    } finally {
      setGeneratingPosterId(null);
    }
  }

  return (
    <div className="space-y-10">
      <form
        onSubmit={handleUpload}
        className="space-y-5 rounded-2xl border border-line bg-card p-6"
      >
        <h2 className="font-display text-3xl leading-none text-ink">
          Upload memories
        </h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <label
              htmlFor="memory-date"
              className="block text-sm font-medium text-ink"
            >
              Memory date
            </label>
            <input
              id="memory-date"
              type="date"
              value={takenAt}
              onChange={(event) => setTakenAt(event.target.value)}
              suppressHydrationWarning
              required
              className="w-full rounded-xl border border-line bg-page px-4 py-2.5 text-ink outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="memory-location"
              className="block text-sm font-medium text-ink"
            >
              Location
            </label>
            <input
              id="memory-location"
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              placeholder="Albert Dock"
              className="w-full rounded-xl border border-line bg-page px-4 py-2.5 text-ink outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="memory-event"
              className="block text-sm font-medium text-ink"
            >
              Event
            </label>
            <input
              id="memory-event"
              type="text"
              value={event}
              onChange={(event) => setEvent(event.target.value)}
              placeholder="Christmas 2025"
              className="w-full rounded-xl border border-line bg-page px-4 py-2.5 text-ink outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/30"
            />
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="media-files"
            className="block text-sm font-medium text-ink"
          >
            Files
          </label>
          <input
            id="media-files"
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={handleFileChange}
            className="block w-full cursor-pointer rounded-xl border border-dashed border-line bg-page px-4 py-3 text-sm text-muted file:mr-3 file:rounded-full file:border-0 file:bg-pill file:px-4 file:py-1.5 file:text-xs file:font-medium file:text-ink"
          />
        </div>

        {selectedFiles.length > 0 ? (
          <ul className="space-y-3">
            {selectedFiles.map((entry) => (
              <li
                key={entry.id}
                className="space-y-2 rounded-xl border border-line bg-page/60 p-4"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-sm font-medium text-ink">
                    {entry.file.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted">
                      {entry.status === "uploading"
                        ? `${entry.progress}%`
                        : entry.status === "uploaded"
                          ? "Uploaded"
                          : entry.status === "error"
                            ? "Failed"
                            : "Ready"}
                    </span>
                    {!uploading ? (
                      <button
                        type="button"
                        onClick={() => removeSelectedFile(entry.id)}
                        className="text-xs text-muted underline-offset-2 transition hover:text-ink hover:underline"
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>

                <label
                  htmlFor={`caption-${entry.id}`}
                  className="block text-xs text-muted"
                >
                  {`Caption for ${entry.file.name}`}
                </label>
                <input
                  id={`caption-${entry.id}`}
                  type="text"
                  value={entry.caption}
                  disabled={uploading || entry.status === "uploaded"}
                  onChange={(event) =>
                    updateSelectedFile(entry.id, { caption: event.target.value })
                  }
                  placeholder="Optional caption"
                  className="w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink outline-none transition placeholder:text-muted/60 focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-60"
                />

                {entry.status === "uploading" ? (
                  <div className="h-1.5 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full rounded-full bg-accent transition-all"
                      style={{ width: `${entry.progress}%` }}
                    />
                  </div>
                ) : null}

                {entry.error ? (
                  <p role="alert" className="text-xs text-accent">
                    {entry.error}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}

        <button
          type="submit"
          disabled={uploading || pendingCount === 0}
          className="inline-flex items-center justify-center rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
        >
          {uploading
            ? "Uploading…"
            : pendingCount === 0
              ? "All uploaded"
              : `Upload ${pendingCount} ${
                  pendingCount === 1 ? "file" : "files"
                }`}
        </button>
      </form>

      <section aria-label="Existing media" className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="font-display text-3xl leading-none text-ink">
            Existing media
          </h2>
          {loadingMedia ? (
            <span role="status" className="text-xs text-muted">
              Loading…
            </span>
          ) : null}
        </div>

        {mediaError ? (
          <p role="alert" className="text-sm text-accent">
            {mediaError}
          </p>
        ) : null}

        {!loadingMedia && items.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-10 text-center text-sm text-muted">
            No memories uploaded yet.
          </p>
        ) : null}

        <ul className="space-y-3">
          {items.map((item) => {
            const label = item.caption ?? item.id;
            return (
              <li
                key={item.id}
                className="flex items-center gap-4 rounded-2xl border border-line bg-card p-3"
              >
                <div className="relative flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pill">
                  {item.type === "video" ? (
                    item.posterUrl ? (
                      <Image
                        src={item.posterUrl}
                        alt=""
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    ) : (
                      <span aria-hidden className="text-lg text-muted">
                        ▶
                      </span>
                    )
                  ) : (
                    <Image
                      src={item.url}
                      alt=""
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-ink">
                    {item.caption ?? "Untitled memory"}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    {item.takenAt}
                    {item.event ? ` · ${item.event}` : ""}
                    {item.location ? ` · ${item.location}` : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {item.type === "video" && !item.posterUrl ? (
                    <button
                      type="button"
                      onClick={() => void handleGeneratePoster(item)}
                      disabled={generatingPosterId === item.id}
                      className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent disabled:opacity-60"
                    >
                      {generatingPosterId === item.id
                        ? "Generating…"
                        : "Generate thumbnail"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setPendingDelete(item)}
                    disabled={deletingId === item.id}
                    aria-label={`Delete ${label}`}
                    className="rounded-full border border-line px-3 py-1.5 text-xs font-medium text-muted transition hover:border-accent hover:text-accent disabled:opacity-60"
                  >
                    {deletingId === item.id ? "Deleting…" : "Delete"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {pendingDelete ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
          onClick={() => {
            if (!deletingId) setPendingDelete(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-dialog-title"
            className="w-full max-w-md rounded-2xl border border-line bg-card p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="delete-dialog-title"
              className="font-display text-3xl leading-none text-ink"
            >
              Delete this memory?
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              “{pendingDelete.caption ?? pendingDelete.id}” will be permanently
              removed from the gallery. This cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={deletingId === pendingDelete.id}
                className="rounded-full border border-line px-4 py-2 text-sm font-medium text-muted transition hover:border-ink/40 hover:text-ink disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deletingId === pendingDelete.id}
                className="rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink transition hover:opacity-90 disabled:opacity-60"
              >
                {deletingId === pendingDelete.id
                  ? "Deleting…"
                  : "Delete memory"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
