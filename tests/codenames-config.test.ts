import { afterEach, describe, expect, it, vi } from "vitest";
import { getCodenamesConfig } from "@/lib/codenames/config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getCodenamesConfig", () => {
  it("returns defaults when env is unset", () => {
    vi.stubEnv("CODENAMES_MAX_ROOMS", "");
    vi.stubEnv("CODENAMES_MAX_PLAYERS", "");
    expect(getCodenamesConfig()).toEqual({ maxRooms: 2, maxPlayers: 10 });
  });

  it("parses valid env values", () => {
    vi.stubEnv("CODENAMES_MAX_ROOMS", "3");
    vi.stubEnv("CODENAMES_MAX_PLAYERS", "8");
    expect(getCodenamesConfig()).toEqual({ maxRooms: 3, maxPlayers: 8 });
  });

  it.each(["", "abc", "0", "-2", "3.5"])(
    "falls back to defaults for invalid env value %j",
    (value) => {
      vi.stubEnv("CODENAMES_MAX_ROOMS", value);
      vi.stubEnv("CODENAMES_MAX_PLAYERS", value);
      expect(getCodenamesConfig()).toEqual({ maxRooms: 2, maxPlayers: 10 });
    },
  );

  it("clamps maxPlayers to the minimum player count", () => {
    vi.stubEnv("CODENAMES_MAX_ROOMS", "2");
    vi.stubEnv("CODENAMES_MAX_PLAYERS", "2");
    expect(getCodenamesConfig()).toEqual({ maxRooms: 2, maxPlayers: 4 });
  });
});
