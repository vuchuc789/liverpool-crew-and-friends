// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Gallery } from "@/app/gallery";
import type { GalleryMedia } from "@/lib/media";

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

const items: GalleryMedia[] = [
  makeMedia({
    id: "photo-albert",
    url: "https://example.public.blob.vercel-storage.com/photo-albert.jpg",
    caption: "Docks at golden hour",
    location: "Albert Dock",
    createdAt: "2026-08-14T10:00:00.000Z",
  }),
  makeMedia({
    id: "video-poster",
    type: "video",
    url: "https://example.public.blob.vercel-storage.com/clip-poster.mp4",
    posterUrl: "https://example.public.blob.vercel-storage.com/poster.jpg",
    caption: "Video with poster",
    location: "Pier Head",
    durationSeconds: 75,
    createdAt: "2026-08-14T09:00:00.000Z",
  }),
  makeMedia({
    id: "video-no-poster",
    type: "video",
    url: "https://example.public.blob.vercel-storage.com/clip-no-poster.mp4",
    posterUrl: null,
    width: null,
    height: null,
    caption: "Video without poster",
    durationSeconds: null,
    createdAt: "2026-08-14T08:00:00.000Z",
  }),
  makeMedia({
    id: "photo-null-dims",
    url: "https://example.public.blob.vercel-storage.com/photo-null-dims.jpg",
    width: null,
    height: null,
    caption: "<script>alert(1)</script>",
    createdAt: "2026-08-14T07:00:00.000Z",
  }),
  makeMedia({
    id: "older-park",
    url: "https://example.public.blob.vercel-storage.com/older-park.jpg",
    caption: "Older park memory",
    location: "Sefton Park",
    takenAt: "2026-06-21",
    createdAt: "2026-06-21T10:00:00.000Z",
  }),
];

describe("Gallery", () => {
  it("selects the newest date by default", () => {
    render(<Gallery items={items} />);

    const pivot = screen.getByRole("button", { name: /14 Aug 2026/ });
    expect(pivot.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Docks at golden hour")).toBeTruthy();
    expect(screen.queryByText("Older park memory")).toBeNull();
    expect(
      screen.getByAltText("Docks at golden hour").getAttribute("loading"),
    ).toBe("eager");
  });

  it("joins distinct non-empty locations on the pivot label", () => {
    render(<Gallery items={items} />);

    const pivot = screen.getByRole("button", { name: /14 Aug 2026/ });
    expect(pivot.textContent).toContain("Albert Dock · Pier Head");
    expect(pivot.textContent).toContain("4");
  });

  it("shows event labels in pivots and day headings, falling back to location", () => {
    render(
      <Gallery
        items={[
          makeMedia({
            id: "event-1",
            caption: "Turkey and crackers",
            location: "Albert Dock",
            event: "Christmas 2025",
            takenAt: "2025-12-25",
            createdAt: "2025-12-25T10:00:00.000Z",
          }),
        ]}
      />,
    );

    const pivot = screen.getByRole("button", { name: /25 Dec 2025/ });
    expect(pivot.textContent).toContain("Christmas 2025");
    expect(pivot.textContent).not.toContain("Albert Dock");
    expect(
      screen.getByRole("heading", { name: "Christmas 2025" }),
    ).toBeTruthy();
    expect(screen.getByText("Albert Dock")).toBeTruthy();
  });

  it("omits the separator from a pivot with only null locations", () => {
    render(
      <Gallery
        items={[
          makeMedia({
            id: "no-location-1",
            caption: "First",
            location: null,
            createdAt: "2026-08-14T10:00:00.000Z",
          }),
          makeMedia({
            id: "no-location-2",
            caption: "Second",
            location: null,
            createdAt: "2026-08-14T09:00:00.000Z",
          }),
        ]}
      />,
    );

    const pivot = screen.getByRole("button", { name: /14 Aug 2026/ });
    expect(pivot.textContent).toContain("14 Aug 2026");
    expect(pivot.textContent).toContain("2");
    expect(pivot.textContent).not.toContain("·");
  });

  it("switches the active day when clicking another pivot", async () => {
    const user = userEvent.setup();
    render(<Gallery items={items} />);

    await user.click(screen.getByRole("button", { name: /21 Jun 2026/ }));

    expect(
      screen.getByRole("heading", { name: "Sefton Park" }),
    ).toBeTruthy();
    expect(screen.getByText("Older park memory")).toBeTruthy();
  });

  it("navigates the lightbox with the next button and closes on Escape", async () => {
    const user = userEvent.setup();
    render(<Gallery items={items} />);

    await user.click(
      screen.getByRole("button", { name: "Open Docks at golden hour" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Docks at golden hour")).toBeTruthy();

    await user.click(
      within(dialog).getByRole("button", { name: "Next memory" }),
    );
    expect(within(dialog).getByText("Video with poster")).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("renders the lightbox in a portal with a working close button", async () => {
    const user = userEvent.setup();
    render(<Gallery items={items} />);

    await user.click(
      screen.getByRole("button", { name: "Open Docks at golden hour" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.parentElement).toBe(document.body);

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("handles missing posters, missing dimensions, and hostile captions safely", () => {
    render(<Gallery items={items} />);

    const videoCard = screen.getByRole("button", {
      name: "Open Video without poster",
    });
    expect(videoCard.querySelector("img")).toBeNull();

    const nullDimsCard = screen.getByRole("button", {
      name: "Open <script>alert(1)</script>",
    });
    expect(nullDimsCard.style.aspectRatio).toBe("4 / 3");

    const hostileCaption = screen.getByText("<script>alert(1)</script>");
    expect(hostileCaption.textContent).toBe("<script>alert(1)</script>");
    expect(document.querySelector("script")).toBeNull();
  });
});
