import { describe, expect, it } from "vitest";
import {
  isOwnedMediaPath,
  isOwnedPosterPath,
  mediaPathPrefix,
  posterPathPrefix,
} from "@/lib/upload-paths";

describe("upload paths", () => {
  it("builds user-scoped prefixes", () => {
    expect(mediaPathPrefix("user-1")).toBe("memories/user-1/");
    expect(posterPathPrefix("user-1")).toBe("posters/user-1/");
  });

  it("accepts only paths under the user's media prefix", () => {
    expect(isOwnedMediaPath("user-1", "memories/user-1/photo.jpg")).toBe(true);
    expect(isOwnedMediaPath("user-1", "memories/user-2/photo.jpg")).toBe(false);
    expect(isOwnedMediaPath("user-1", "memories/user-1/")).toBe(false);
    expect(isOwnedMediaPath("user-1", "memories/user-1/../user-2/a.jpg")).toBe(
      false,
    );
    expect(isOwnedMediaPath("user-1", "posters/user-1/a.jpg")).toBe(false);
    expect(isOwnedMediaPath("user-1", "memories/photo.jpg")).toBe(false);
  });

  it("accepts only paths under the user's poster prefix", () => {
    expect(isOwnedPosterPath("user-1", "posters/user-1/poster.jpg")).toBe(true);
    expect(isOwnedPosterPath("user-1", "posters/user-2/poster.jpg")).toBe(false);
    expect(isOwnedPosterPath("user-1", "posters/user-1/")).toBe(false);
    expect(isOwnedPosterPath("user-1", "posters/user-1/../user-2/a.jpg")).toBe(
      false,
    );
    expect(isOwnedPosterPath("user-1", "memories/user-1/a.jpg")).toBe(false);
    expect(isOwnedPosterPath("user-1", "posters/poster.jpg")).toBe(false);
  });
});
