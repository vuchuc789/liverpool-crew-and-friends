export type VideoMetadata = {
  posterBlob: Blob | null;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
};

const EMPTY_METADATA: VideoMetadata = {
  posterBlob: null,
  width: null,
  height: null,
  durationSeconds: null,
};

const EVENT_TIMEOUT_MS = 5000;

function waitForVideoEvent(video: HTMLVideoElement, eventName: string) {
  return new Promise<void>((resolve, reject) => {
    function cleanup() {
      clearTimeout(timer);
      video.removeEventListener(eventName, onEvent);
      video.removeEventListener("error", onError);
    }

    const onEvent = () => {
      cleanup();
      resolve();
    };

    const onError = () => {
      cleanup();
      reject(new Error(`Video failed while waiting for ${eventName}`));
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for video ${eventName}`));
    }, EVENT_TIMEOUT_MS);

    video.addEventListener(eventName, onEvent);
    video.addEventListener("error", onError);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", 0.8);
  });
}

export async function captureVideoPosterFromUrl(
  url: string,
): Promise<Blob | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    const file = new File([blob], "video", {
      type: blob.type || "video/mp4",
    });
    const metadata = await captureVideoMetadata(file);
    return metadata.posterBlob;
  } catch {
    return null;
  }
}

export async function captureVideoMetadata(file: File): Promise<VideoMetadata> {
  let objectUrl: string | null = null;
  let video: HTMLVideoElement | null = null;

  try {
    objectUrl = URL.createObjectURL(file);
    video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.setAttribute("aria-hidden", "true");
    video.style.position = "fixed";
    video.style.left = "-9999px";
    video.style.top = "0";
    video.style.width = "1px";
    video.style.height = "1px";
    document.body.appendChild(video);
    video.src = objectUrl;

    await waitForVideoEvent(video, "loadeddata");

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      throw new Error("Video has no dimensions");
    }

    const durationSeconds = Number.isFinite(video.duration)
      ? Math.round(video.duration)
      : null;

    if (durationSeconds !== null) {
      video.currentTime = Math.min(0.1, durationSeconds / 2);
      await waitForVideoEvent(video, "seeked");
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas context unavailable");
    }
    context.drawImage(video, 0, 0, width, height);

    const posterBlob = await canvasToBlob(canvas);
    if (!posterBlob) {
      throw new Error("Poster capture failed");
    }

    return {
      posterBlob,
      width,
      height,
      durationSeconds,
    };
  } catch {
    return { ...EMPTY_METADATA };
  } finally {
    try {
      if (video) {
        video.removeAttribute("src");
        video.remove();
      }
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    } catch {
      // Cleanup failures must not break the always-resolving contract.
    }
  }
}
