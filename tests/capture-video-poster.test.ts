// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { captureVideoMetadata } from "@/app/manage/capture-video-poster";

const createObjectURL = vi.fn(() => "blob:test-video");
const revokeObjectURL = vi.fn();

function stubDocumentCreateElement(
  replacements: Partial<Record<"video" | "canvas", Element>>,
) {
  const realCreateElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((
    tagName: string,
    options?: ElementCreationOptions,
  ) => {
    if (tagName === "video" && replacements.video) {
      return replacements.video;
    }
    if (tagName === "canvas" && replacements.canvas) {
      return replacements.canvas;
    }
    return realCreateElement(tagName, options);
  }) as typeof document.createElement);
}

function autoDispatchVideoEvent(video: HTMLVideoElement, eventToDispatch: string) {
  const originalAddEventListener = video.addEventListener.bind(video);
  video.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    originalAddEventListener(type, listener, options);
    if (type === "loadeddata") {
      queueMicrotask(() => video.dispatchEvent(new Event(eventToDispatch)));
    }
  }) as typeof video.addEventListener;
}

describe("captureVideoMetadata", () => {
  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("captures dimensions, rounded integer duration, and poster, then cleans up", async () => {
    const posterBlob = new Blob(["poster"], { type: "image/jpeg" });
    const video = document.createElement("video");
    let currentTime = 0;

    Object.defineProperty(video, "videoWidth", {
      configurable: true,
      value: 640,
    });
    Object.defineProperty(video, "videoHeight", {
      configurable: true,
      value: 360,
    });
    Object.defineProperty(video, "duration", {
      configurable: true,
      value: 5.6,
    });
    Object.defineProperty(video, "currentTime", {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => {
        currentTime = value;
        queueMicrotask(() => video.dispatchEvent(new Event("seeked")));
      },
    });
    autoDispatchVideoEvent(video, "loadeddata");

    const canvas = document.createElement("canvas");
    Object.defineProperty(canvas, "getContext", {
      configurable: true,
      value: vi.fn(() => ({ drawImage: vi.fn() })),
    });
    Object.defineProperty(canvas, "toBlob", {
      configurable: true,
      value: (callback: BlobCallback) => callback(posterBlob),
    });

    stubDocumentCreateElement({ video, canvas });

    const result = await captureVideoMetadata(
      new File(["video"], "clip.mp4", { type: "video/mp4" }),
    );

    expect(result).toEqual({
      posterBlob,
      width: 640,
      height: 360,
      durationSeconds: 6,
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-video");
    expect(video.isConnected).toBe(false);
  });

  it("returns all-null metadata and still cleans up when video loading fails", async () => {
    const video = document.createElement("video");
    autoDispatchVideoEvent(video, "error");
    stubDocumentCreateElement({ video });

    const result = await captureVideoMetadata(
      new File(["video"], "broken.mp4", { type: "video/mp4" }),
    );

    expect(result).toEqual({
      posterBlob: null,
      width: null,
      height: null,
      durationSeconds: null,
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:test-video");
    expect(video.isConnected).toBe(false);
  });
});
