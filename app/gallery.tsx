"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  formatDuration,
  formatEventLabel,
  formatLocationLabel,
  groupMediaByDate,
  type GalleryMedia,
} from "@/lib/media";

function formatDate(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${date}T12:00:00`));
}

function getAspectRatio(memory: GalleryMedia): string {
  if (
    memory.width !== null &&
    memory.height !== null &&
    memory.width > 0 &&
    memory.height > 0
  ) {
    return `${memory.width} / ${memory.height}`;
  }
  return "4 / 3";
}

function PlayIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`size-5 ${direction === "left" ? "" : "rotate-180"}`}
      aria-hidden
    >
      <path d="m14 6-6 6 6 6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      className="size-5"
      aria-hidden
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function CalendarIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden
    >
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </svg>
  );
}

function MemoryCard({
  memory,
  onOpen,
  eager = false,
}: {
  memory: GalleryMedia;
  onOpen: () => void;
  eager?: boolean;
}) {
  const caption = memory.caption ?? "Memory";
  const durationText = formatDuration(memory.durationSeconds);
  const meta = [memory.event, memory.location].filter(Boolean).join(" · ");

  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative mb-4 block w-full break-inside-avoid overflow-hidden rounded-2xl bg-card text-left ring-1 ring-line transition duration-300 hover:ring-accent/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      style={{ aspectRatio: getAspectRatio(memory) }}
      aria-label={`Open ${caption}`}
    >
      {memory.type === "video" ? (
        <>
          {memory.posterUrl ? (
            <Image
              src={memory.posterUrl}
              alt={caption}
              fill
              loading={eager ? "eager" : undefined}
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover transition duration-700 group-hover:scale-[1.03]"
            />
          ) : (
            <span
              aria-hidden
              className="absolute inset-0 bg-gradient-to-br from-accent/80 via-accent/45 to-page"
            />
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/0 to-black/0" />
          {durationText && memory.posterUrl && (
            <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium tracking-wide text-white backdrop-blur">
              <PlayIcon className="size-3" />
              {durationText}
            </span>
          )}
          <span className="absolute top-1/2 left-1/2 flex size-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-black shadow-lg transition duration-300 group-hover:scale-110">
            <PlayIcon className="ml-0.5 size-5" />
          </span>
        </>
      ) : (
        <Image
          src={memory.url}
          alt={caption}
          fill
          loading={eager ? "eager" : undefined}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover transition duration-700 group-hover:scale-[1.03]"
        />
      )}

      <span className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/10 to-transparent p-4 opacity-0 transition duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
        <span className="text-sm font-medium text-white">{caption}</span>
        {meta ? (
          <span className="mt-1 text-xs text-white/65">{meta}</span>
        ) : null}
      </span>
    </button>
  );
}

function Lightbox({
  memories: visible,
  index,
  onClose,
  onNavigate,
}: {
  memories: GalleryMedia[];
  index: number;
  onClose: () => void;
  onNavigate: (nextIndex: number) => void;
}) {
  const memory = visible[index];

  const goPrev = useCallback(() => {
    onNavigate((index - 1 + visible.length) % visible.length);
  }, [index, onNavigate, visible.length]);

  const goNext = useCallback(() => {
    onNavigate((index + 1) % visible.length);
  }, [index, onNavigate, visible.length]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") goPrev();
      if (event.key === "ArrowRight") goNext();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goNext, goPrev, onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  if (!memory) return null;

  const caption = memory.caption ?? "Memory";
  const meta = [memory.event, memory.location, formatDate(memory.takenAt)]
    .filter(Boolean)
    .join(" · ");

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption}
      className="fixed inset-0 z-[100] flex flex-col bg-black/95 backdrop-blur-sm"
      onClick={onClose}
    >
      <div className="flex items-center justify-between px-4 py-4 sm:px-6">
        <span className="text-xs font-medium tracking-[0.2em] text-white/50 uppercase">
          {index + 1} / {visible.length}
        </span>
        <button
          type="button"
          onClick={onClose}
          className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          aria-label="Close"
        >
          <CloseIcon />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-20"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={goPrev}
          className="absolute left-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 sm:left-5"
          aria-label="Previous memory"
        >
          <ArrowIcon direction="left" />
        </button>

        {memory.type === "video" ? (
          <video
            key={memory.id}
            src={memory.url}
            poster={memory.posterUrl ?? undefined}
            controls
            autoPlay
            playsInline
            className="max-h-full max-w-full rounded-lg shadow-2xl"
          />
        ) : (
          <div className="relative h-full w-full">
            <Image
              key={memory.id}
              src={memory.url}
              alt={caption}
              fill
              sizes="90vw"
              className="object-contain"
            />
          </div>
        )}

        <button
          type="button"
          onClick={goNext}
          className="absolute right-3 z-10 flex size-11 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 sm:right-5"
          aria-label="Next memory"
        >
          <ArrowIcon direction="right" />
        </button>
      </div>

      <div
        className="mx-auto w-full max-w-3xl px-6 py-5 text-center"
        onClick={(event) => event.stopPropagation()}
      >
        <p className="text-lg font-medium text-white">{caption}</p>
        <p className="mt-1 text-sm text-white/55">{meta}</p>
      </div>
    </div>,
    document.body,
  );
}

export function Gallery({ items }: { items: GalleryMedia[] }) {
  const groups = useMemo(() => groupMediaByDate(items), [items]);

  const [activeDate, setActiveDate] = useState(groups[0]?.date ?? "");
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  const activeGroup = groups.find((group) => group.date === activeDate) ?? groups[0];

  if (!activeGroup) {
    return (
      <div className="rounded-2xl border border-dashed border-line px-6 py-20 text-center text-muted">
        Nothing here yet.
      </div>
    );
  }

  const activeLocationLabel = formatLocationLabel(activeGroup.locations);
  const activeEventLabel = formatEventLabel(activeGroup.events);

  return (
    <>
      <section aria-label="Timeline" className="mb-10">
        <div className="overflow-x-auto pb-2">
          <div className="relative flex min-w-max items-start gap-8 px-2 sm:gap-12">
            <div
              aria-hidden
              className="absolute top-[7px] right-2 left-2 h-px bg-line"
            />
            {groups.map((group) => {
              const active = group.date === activeGroup.date;
              const eventLabel = formatEventLabel(group.events);
              const locationLabel = formatLocationLabel(group.locations);
              const label = eventLabel || locationLabel;
              return (
                <button
                  key={group.date}
                  type="button"
                  onClick={() => {
                    setActiveDate(group.date);
                    setOpenIndex(null);
                  }}
                  className="group relative flex min-w-[104px] flex-col items-center gap-3 text-center focus-visible:outline-none"
                  aria-pressed={active}
                >
                  <span
                    className={`relative flex size-[15px] items-center justify-center rounded-full border-2 transition ${
                      active
                        ? "border-accent bg-accent"
                        : "border-line bg-page group-hover:border-accent/70"
                    }`}
                  >
                    {active && (
                      <span className="absolute -inset-2 rounded-full border border-accent/40" />
                    )}
                  </span>
                  <span className="flex flex-col gap-0.5">
                    <span
                      className={`font-display text-xl leading-none transition ${
                        active ? "text-ink" : "text-muted group-hover:text-ink"
                      }`}
                    >
                      {formatDate(group.date)}
                    </span>
                    <span
                      className={`text-xs transition ${
                        active ? "text-accent" : "text-muted/80"
                      }`}
                    >
                      {label
                        ? `${label} · ${group.items.length}`
                        : group.items.length}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section aria-label={`Memories from ${formatDate(activeGroup.date)}`}>
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-medium tracking-[0.18em] text-muted uppercase">
              <CalendarIcon />
              {formatDate(activeGroup.date)}
            </p>
            {activeEventLabel || activeLocationLabel ? (
              <h2 className="mt-1 font-display text-4xl leading-none text-ink">
                {activeEventLabel || activeLocationLabel}
              </h2>
            ) : null}
            {activeEventLabel && activeLocationLabel ? (
              <p className="mt-1 text-sm text-muted">{activeLocationLabel}</p>
            ) : null}
          </div>
          <p className="text-sm text-muted">
            {activeGroup.items.length}{" "}
            {activeGroup.items.length === 1 ? "memory" : "memories"}
          </p>
        </div>

        <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
          {activeGroup.items.map((memory, index) => (
            <MemoryCard
              key={memory.id}
              memory={memory}
              onOpen={() => setOpenIndex(index)}
              eager={index === 0}
            />
          ))}
        </div>
      </section>

      {openIndex !== null && (
        <Lightbox
          memories={activeGroup.items}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onNavigate={setOpenIndex}
        />
      )}
    </>
  );
}
