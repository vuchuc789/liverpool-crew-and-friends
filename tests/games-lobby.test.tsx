// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomSummary } from "@/lib/codenames/types";

const { pushMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/games",
}));

import { LobbyClient } from "@/app/games/lobby-client";

function makeRoom(overrides: Partial<RoomSummary> = {}): RoomSummary {
  return {
    id: "room-1",
    status: "waiting",
    playerCount: 2,
    maxPlayers: 10,
    createdAt: "2027-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type FetchHandler = (
  method: string,
  url: string,
  body: unknown,
) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    return handler(method, url, body);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

beforeEach(() => {
  pushMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("LobbyClient", () => {
  it("loads rooms and renders status, players, and capacity", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [
            makeRoom({ id: "room-1", status: "waiting", playerCount: 2 }),
            makeRoom({
              id: "room-2",
              status: "playing",
              playerCount: 5,
              maxPlayers: 8,
            }),
            makeRoom({ id: "room-3", status: "finished", playerCount: 4 }),
          ],
          currentRoomId: null,
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    expect(await screen.findByText("2/10 players")).toBeTruthy();
    expect(screen.getByText("waiting")).toBeTruthy();
    expect(screen.getByText("playing")).toBeTruthy();
    expect(screen.getByText("finished")).toBeTruthy();
    expect(screen.getByText("5/8 players")).toBeTruthy();
    expect(screen.getByText("4/10 players")).toBeTruthy();
    expect(screen.getByText("8 spots left")).toBeTruthy();
    expect(screen.getByText("3 spots left")).toBeTruthy();
  });

  it("creates a room and navigates into it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({ rooms: [], currentRoomId: null });
      }
      if (method === "POST" && url === "/api/codenames/rooms") {
        return jsonResponse({ roomId: "new-room" }, 201);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    await screen.findByRole("button", { name: "Create room" });
    await user.click(screen.getByRole("button", { name: "Create room" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games/codenames/new-room");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms" &&
          (init?.method ?? "GET").toUpperCase() === "POST",
      ),
    ).toBe(true);
  });

  it("joins a waiting room and navigates into it", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [makeRoom({ id: "room-1", status: "waiting" })],
          currentRoomId: null,
        });
      }
      if (method === "POST" && url === "/api/codenames/rooms/room-1/join") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    await user.click(await screen.findByRole("button", { name: "Join" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games/codenames/room-1");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms/room-1/join" &&
          (init?.method ?? "GET").toUpperCase() === "POST" &&
          JSON.stringify(JSON.parse(String(init?.body))) === "{}",
      ),
    ).toBe(true);
  });

  it("shows a team picker for a playing room and joins with the chosen team", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [makeRoom({ id: "room-2", status: "playing" })],
          currentRoomId: null,
        });
      }
      if (method === "POST" && url === "/api/codenames/rooms/room-2/join") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    await user.click(await screen.findByRole("button", { name: "Join" }));
    expect(
      fetchMock.mock.calls.some(
        ([input]) => String(input) === "/api/codenames/rooms/room-2/join",
      ),
    ).toBe(false);

    const red = screen.getByRole("button", { name: "Red" });
    const blue = screen.getByRole("button", { name: "Blue" });
    expect(red).toBeTruthy();
    expect(blue).toBeTruthy();

    await user.click(blue);

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games/codenames/room-2");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms/room-2/join" &&
          (init?.method ?? "GET").toUpperCase() === "POST" &&
          JSON.parse(String(init?.body))?.team === "blue",
      ),
    ).toBe(true);
  });

  it("shows a link to the current room", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [makeRoom({ id: "room-9", status: "waiting" })],
          currentRoomId: "room-9",
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    const link = await screen.findByRole("link", { name: /rejoin/i });
    expect(link.getAttribute("href")).toBe("/games/codenames/room-9");
  });

  it("rejoins a reserved current room through the join API even when it is full", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [
            makeRoom({
              id: "room-9",
              status: "playing",
              playerCount: 10,
              maxPlayers: 10,
            }),
          ],
          currentRoomId: "room-9",
          currentRoomHasLeft: true,
        });
      }
      if (method === "POST" && url === "/api/codenames/rooms/room-9/join") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    const rejoin = await screen.findByRole("button", {
      name: "Rejoin current room",
    });
    expect(screen.queryByRole("link", { name: /rejoin/i })).toBeNull();
    await user.click(rejoin);

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games/codenames/room-9");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms/room-9/join" &&
          (init?.method ?? "GET").toUpperCase() === "POST" &&
          JSON.stringify(JSON.parse(String(init?.body))) === "{}",
      ),
    ).toBe(true);
  });

  it("disables Join on the current room", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [makeRoom({ id: "room-9", status: "waiting" })],
          currentRoomId: "room-9",
          currentRoomHasLeft: false,
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    await screen.findByRole("link", { name: /rejoin/i });
    const joinButton = screen.getByRole("button", {
      name: "Join",
    }) as HTMLButtonElement;
    expect(joinButton.disabled).toBe(true);
  });

  it("shows an alert when loading rooms fails", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({ error: "Failed to load rooms" }, 500);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Failed to load rooms");
  });

  it("shows an alert when joining fails", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({
          rooms: [makeRoom({ id: "room-1", status: "waiting" })],
          currentRoomId: null,
        });
      }
      if (method === "POST" && url === "/api/codenames/rooms/room-1/join") {
        return jsonResponse({ error: "Room is full" }, 409);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    const card = (await screen.findByText("2/10 players")).closest("li");
    expect(card).toBeTruthy();
    await user.click(within(card as HTMLElement).getByRole("button", { name: "Join" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Room is full");
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("shows an alert when creating a room fails", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/codenames/rooms") {
        return jsonResponse({ rooms: [], currentRoomId: null });
      }
      if (method === "POST" && url === "/api/codenames/rooms") {
        return jsonResponse({ error: "Room limit reached" }, 409);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<LobbyClient />);

    await screen.findByRole("button", { name: "Create room" });
    await user.click(screen.getByRole("button", { name: "Create room" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Room limit reached");
  });
});
