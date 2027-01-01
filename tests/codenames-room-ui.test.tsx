// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CardColor,
  ProjectedCard,
  RoomSnapshot,
  Team,
} from "@/lib/codenames/types";

const {
  pushMock,
  refreshMock,
  redirectMock,
  connectionMock,
  requireMemberMock,
  getRoomSnapshotMock,
  sendActionMock,
  socketMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  connectionMock: vi.fn(async () => undefined),
  requireMemberMock: vi.fn(),
  getRoomSnapshotMock: vi.fn(),
  sendActionMock: vi.fn(() => true),
  socketMock: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  redirect: redirectMock,
}));

vi.mock("@/lib/authz", () => ({
  requireMember: requireMemberMock,
}));

vi.mock("@/lib/codenames/actions", () => ({
  getRoomSnapshotForUser: getRoomSnapshotMock,
}));

vi.mock("@/app/app-header", () => ({
  AppHeader: ({ user }: { user: { id: string } }) => (
    <header data-testid="app-header">{user.id}</header>
  ),
}));

vi.mock("@/app/games/codenames/[roomId]/use-codenames-socket", () => ({
  useCodenamesSocket: socketMock,
}));

import { CodenamesRoomClient } from "@/app/games/codenames/[roomId]/codenames-room-client";
import RoomPage from "@/app/games/codenames/[roomId]/page";

const MAP: CardColor[] = Array.from({ length: 25 }, (_, position) => {
  const colors: CardColor[] = ["red", "blue", "neutral", "black"];
  return colors[position % colors.length];
});

const ALL_POSITIONS = Array.from({ length: 25 }, (_, position) => position);

function makeCards(
  showColors: boolean,
  revealedPositions: number[] = [],
): ProjectedCard[] {
  const revealed = new Set(revealedPositions);
  return Array.from({ length: 25 }, (_, position) => ({
    position,
    word: `Word ${position + 1}`,
    color: showColors || revealed.has(position) ? MAP[position] : null,
    revealed: revealed.has(position),
  }));
}

function makeWaitingSnapshot(
  options: { role?: "spymaster" | "guesser"; occupied?: boolean } = {},
): RoomSnapshot {
  const { role = "spymaster", occupied = true } = options;
  const isSpymaster = role === "spymaster";
  const players: RoomSnapshot["players"] = [
    {
      userId: "u1",
      displayName: "Alice",
      team: "red",
      isSpymaster,
      isReady: false,
      isSelf: true,
      online: true,
      hasLeft: false,
    },
    {
      userId: "u2",
      displayName: "Bob",
      team: "blue",
      isSpymaster: true,
      isReady: true,
      isSelf: false,
      online: true,
      hasLeft: false,
    },
    {
      userId: "u3",
      displayName: "Cara",
      team: "red",
      isSpymaster: false,
      isReady: false,
      isSelf: false,
      online: true,
      hasLeft: false,
    },
    {
      userId: "u5",
      displayName: "Dan",
      team: "blue",
      isSpymaster: false,
      isReady: false,
      isSelf: false,
      online: true,
      hasLeft: false,
    },
  ];
  if (!isSpymaster && occupied) {
    players.push({
      userId: "u6",
      displayName: "Eve",
      team: "red",
      isSpymaster: true,
      isReady: false,
      isSelf: false,
      online: true,
      hasLeft: false,
    });
  }
  return {
    roomId: "room-1",
    status: "waiting",
    version: 1,
    players,
    you: {
      userId: "u1",
      team: "red",
      isSpymaster,
      isReady: false,
      agreed: false,
    },
    onlineUserIds: ["u1", "u2", "u3", "u5"],
    game: {
      id: "g1",
      status: "waiting",
      roundNumber: 1,
      startingTeam: null,
      activeTeam: null,
      clueWord: null,
      clueNumber: null,
      guessesUsed: 0,
      selectedPosition: null,
      winnerTeam: null,
      map: isSpymaster ? MAP : null,
      cards: makeCards(isSpymaster),
      agreedUserIds: [],
      canReveal: false,
    },
  };
}

function makePlayingSnapshot(
  options: {
    youTeam?: Team | null;
    isSpymaster?: boolean;
    activeTeam?: Team;
    clueWord?: string | null;
    clueNumber?: number | null;
    guessesUsed?: number;
    selectedPosition?: number | null;
    canReveal?: boolean;
    agreed?: boolean;
    agreedUserIds?: string[];
    revealedPositions?: number[];
  } = {},
): RoomSnapshot {
  const {
    youTeam = "red",
    isSpymaster = true,
    activeTeam = "red",
    clueWord = null,
    clueNumber = null,
    guessesUsed = 0,
    selectedPosition = null,
    canReveal = false,
    agreed = false,
    agreedUserIds = [],
    revealedPositions = [],
  } = options;
  return {
    roomId: "room-1",
    status: "playing",
    version: 2,
    players: [
      {
        userId: "u1",
        displayName: "Alice",
        team: youTeam,
        isSpymaster,
        isReady: true,
        isSelf: true,
        online: true,
        hasLeft: false,
      },
      {
        userId: "u2",
        displayName: "Bob",
        team: "blue",
        isSpymaster: true,
        isReady: true,
        isSelf: false,
        online: true,
        hasLeft: false,
      },
      {
        userId: "u3",
        displayName: "Cara",
        team: "red",
        isSpymaster: false,
        isReady: true,
        isSelf: false,
        online: true,
        hasLeft: false,
      },
      {
        userId: "u4",
        displayName: "Dana",
        team: youTeam,
        isSpymaster: false,
        isReady: true,
        isSelf: false,
        online: true,
        hasLeft: false,
      },
    ],
    you: {
      userId: "u1",
      team: youTeam,
      isSpymaster,
      isReady: true,
      agreed,
    },
    onlineUserIds: ["u1", "u2", "u3", "u4"],
    game: {
      id: "g1",
      status: "playing",
      roundNumber: 1,
      startingTeam: "red",
      activeTeam,
      clueWord,
      clueNumber,
      guessesUsed,
      selectedPosition,
      winnerTeam: null,
      map: isSpymaster ? MAP : null,
      cards: makeCards(isSpymaster, revealedPositions),
      agreedUserIds,
      canReveal,
    },
  };
}

function makeFinishedSnapshot(): RoomSnapshot {
  const base = makePlayingSnapshot({
    isSpymaster: false,
    revealedPositions: ALL_POSITIONS,
  });
  return {
    ...base,
    status: "finished",
    game: {
      ...base.game!,
      status: "finished",
      winnerTeam: "red",
      map: MAP,
      cards: makeCards(true, ALL_POSITIONS),
      canReveal: false,
    },
  };
}

function renderClient(snapshot: RoomSnapshot) {
  return render(
    <CodenamesRoomClient roomId="room-1" initialSnapshot={snapshot} />,
  );
}

function stubLeaveFetch() {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      void input;
      void init;
      return new Response(JSON.stringify({ closed: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
  redirectMock.mockClear();
  connectionMock.mockClear();
  requireMemberMock.mockReset();
  getRoomSnapshotMock.mockReset();
  sendActionMock.mockReset();
  sendActionMock.mockReturnValue(true);
  socketMock.mockReset();
  socketMock.mockImplementation(
    (_roomId: string, initialSnapshot: RoomSnapshot) => ({
      snapshot: initialSnapshot,
      status: "open",
      sendAction: sendActionMock,
      error: null,
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Waiting view", () => {
  it("shows red and blue halves with display names", () => {
    renderClient(makeWaitingSnapshot());

    expect(
      screen.getByRole("region", { name: "Red team" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Blue team" }),
    ).toBeTruthy();
    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
  });

  it("sends select_team when a team button is clicked", async () => {
    const user = userEvent.setup();
    renderClient(makeWaitingSnapshot());

    await user.click(screen.getByRole("button", { name: "Blue" }));

    expect(sendActionMock).toHaveBeenCalledWith({
      type: "select_team",
      team: "blue",
    });
  });

  it("disables the spymaster toggle when another player holds the seat", () => {
    renderClient(makeWaitingSnapshot({ role: "guesser", occupied: true }));

    const toggle = screen.getByRole("button", {
      name: "Spymaster",
    }) as HTMLButtonElement;
    expect(toggle.disabled).toBe(true);
  });

  it("sends toggle_spymaster when the seat is available", async () => {
    const user = userEvent.setup();
    renderClient(makeWaitingSnapshot({ role: "guesser", occupied: false }));

    await user.click(screen.getByRole("button", { name: "Spymaster" }));

    expect(sendActionMock).toHaveBeenCalledWith({
      type: "toggle_spymaster",
      enabled: true,
    });
  });

  it("sends toggle_spymaster to step down when already spymaster", async () => {
    const user = userEvent.setup();
    renderClient(makeWaitingSnapshot({ role: "spymaster" }));

    await user.click(screen.getByRole("button", { name: "Spymaster" }));

    expect(sendActionMock).toHaveBeenCalledWith({
      type: "toggle_spymaster",
      enabled: false,
    });
  });

  it("sends randomize_teams when Randomize teams is clicked", async () => {
    const user = userEvent.setup();
    renderClient(makeWaitingSnapshot());

    await user.click(screen.getByRole("button", { name: "Randomize teams" }));

    expect(sendActionMock).toHaveBeenCalledWith({ type: "randomize_teams" });
  });

  it("leaves the room through the leave API and navigates to /games", async () => {
    const user = userEvent.setup();
    const fetchMock = stubLeaveFetch();
    renderClient(makeWaitingSnapshot());

    await user.click(screen.getByRole("button", { name: "Leave room" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games");
    });
    expect(refreshMock).toHaveBeenCalled();
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms/room-1/leave" &&
          (init?.method ?? "GET").toUpperCase() === "POST",
      ),
    ).toBe(true);
  });

  it("lets a spymaster draw words, draw map, redraw a card, and ready up", async () => {
    const user = userEvent.setup();
    renderClient(makeWaitingSnapshot({ role: "spymaster" }));

    await user.click(screen.getByRole("button", { name: "Draw words" }));
    await user.click(screen.getByRole("button", { name: "Draw map" }));
    const redrawButtons = screen.getAllByRole("button", {
      name: /redraw word/i,
    });
    expect(redrawButtons).toHaveLength(25);
    await user.click(redrawButtons[0]);
    await user.click(screen.getByRole("button", { name: "Ready" }));

    expect(sendActionMock).toHaveBeenNthCalledWith(1, {
      type: "draw_words",
    });
    expect(sendActionMock).toHaveBeenNthCalledWith(2, {
      type: "draw_map",
    });
    expect(sendActionMock).toHaveBeenNthCalledWith(3, {
      type: "redraw_word",
      position: 0,
    });
    expect(sendActionMock).toHaveBeenNthCalledWith(4, {
      type: "set_ready",
      ready: true,
    });

    const board = screen.getByRole("region", { name: "Board" });
    expect(board.querySelectorAll("[data-color]")).toHaveLength(25);
  });

  it("hides map colors and editor controls from non-spymasters", () => {
    renderClient(makeWaitingSnapshot({ role: "guesser", occupied: true }));

    const board = screen.getByRole("region", { name: "Board" });
    expect(within(board).getByText("Word 1")).toBeTruthy();
    expect(board.querySelectorAll("[data-color]")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Draw words" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Draw map" })).toBeNull();
    expect(screen.queryByRole("button", { name: /redraw word/i })).toBeNull();
    const ready = screen.getByRole("button", {
      name: "Ready",
    }) as HTMLButtonElement;
    expect(ready.disabled).toBe(true);
  });

  it("reflects ready state changes from the snapshot", () => {
    const snapshot = makeWaitingSnapshot({ role: "spymaster" });
    const notReady: RoomSnapshot = {
      ...snapshot,
      players: snapshot.players.map((player) => ({
        ...player,
        isReady: false,
      })),
      you: { ...snapshot.you, isReady: false },
    };
    const { rerender } = renderClient(notReady);

    expect(
      screen.getByRole("button", { name: "Ready" }).getAttribute("aria-pressed"),
    ).toBe("false");
    expect(screen.getAllByText("Not ready")).toHaveLength(2);

    const ready: RoomSnapshot = {
      ...notReady,
      players: notReady.players.map((player) =>
        player.isSelf ? { ...player, isReady: true } : player,
      ),
      you: { ...notReady.you, isReady: true },
    };
    socketMock.mockImplementation(() => ({
      snapshot: ready,
      status: "open",
      sendAction: sendActionMock,
      error: null,
    }));
    rerender(
      <CodenamesRoomClient roomId="room-1" initialSnapshot={ready} />,
    );

    expect(
      screen.getByRole("button", { name: "Ready" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(screen.getByRole("region", { name: "Red team" })).getByText(
        "Ready",
      ),
    ).toBeTruthy();
  });
});

describe("Playing view", () => {
  it("shows map colors and submits a clue as the active spymaster", async () => {
    const user = userEvent.setup();
    renderClient(makePlayingSnapshot());

    const board = screen.getByRole("region", { name: "Board" });
    expect(board.querySelectorAll("[data-color]")).toHaveLength(25);
    expect(screen.getByText(/Active team: Red/i)).toBeTruthy();

    await user.type(screen.getByLabelText("Clue word"), "Ocean");
    await user.selectOptions(screen.getByLabelText("Clue number"), "2");
    await user.click(screen.getByRole("button", { name: "Submit clue" }));

    expect(sendActionMock).toHaveBeenCalledWith({
      type: "submit_clue",
      word: "Ocean",
      number: 2,
    });
  });

  it("shows finish and reveal after a clue and respects canReveal", async () => {
    const user = userEvent.setup();
    const locked = makePlayingSnapshot({
      clueWord: "Ocean",
      clueNumber: 2,
      selectedPosition: 4,
      canReveal: false,
    });
    const { rerender } = renderClient(locked);

    const lockedReveal = screen.getByRole("button", {
      name: "Reveal",
    }) as HTMLButtonElement;
    expect(lockedReveal.disabled).toBe(true);

    await user.click(screen.getByRole("button", { name: "Finish turn" }));
    expect(sendActionMock).toHaveBeenCalledWith({ type: "finish_turn" });

    const ready = makePlayingSnapshot({
      clueWord: "Ocean",
      clueNumber: 2,
      selectedPosition: 4,
      canReveal: true,
    });
    socketMock.mockImplementation(() => ({
      snapshot: ready,
      status: "open",
      sendAction: sendActionMock,
      error: null,
    }));
    rerender(
      <CodenamesRoomClient roomId="room-1" initialSnapshot={ready} />,
    );

    const enabledReveal = screen.getByRole("button", {
      name: "Reveal",
    }) as HTMLButtonElement;
    expect(enabledReveal.disabled).toBe(false);
    await user.click(enabledReveal);
    expect(sendActionMock).toHaveBeenCalledWith({ type: "reveal" });
  });

  it("shows no active controls to the inactive team's spymaster", () => {
    renderClient(
      makePlayingSnapshot({
        youTeam: "blue",
        isSpymaster: true,
        activeTeam: "red",
      }),
    );

    expect(screen.queryByLabelText("Clue word")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reveal" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Finish turn" })).toBeNull();
    expect(screen.getByText(/Waiting for Red team/i)).toBeTruthy();
    const board = screen.getByRole("region", { name: "Board" });
    expect(board.querySelectorAll("[data-color]")).toHaveLength(25);
  });

  it("shows words without hidden colors and only reveals known colors", () => {
    const { container } = renderClient(
      makePlayingSnapshot({
        isSpymaster: false,
        revealedPositions: [0],
      }),
    );

    expect(screen.getByText("Word 1")).toBeTruthy();
    expect(screen.getByText("Word 25")).toBeTruthy();

    const board = screen.getByRole("region", { name: "Board" });
    expect(
      board.querySelector('[data-position="0"]')?.getAttribute("data-color"),
    ).toBe("red");
    expect(
      board.querySelector('[data-position="1"]')?.getAttribute("data-color"),
    ).toBeNull();
    expect(board.querySelectorAll("[data-color]")).toHaveLength(1);
    expect(container.querySelector('[data-color="blue"]')).toBeNull();
  });

  it("selects an unrevealed card as the active guesser and not as spymaster", async () => {
    const user = userEvent.setup();
    const guesserSnapshot = makePlayingSnapshot({ isSpymaster: false });
    const { rerender } = renderClient(guesserSnapshot);

    await user.click(screen.getByRole("button", { name: "Word 2" }));
    expect(sendActionMock).toHaveBeenCalledWith({
      type: "select_card",
      position: 1,
    });

    const spymasterSnapshot = makePlayingSnapshot({ isSpymaster: true });
    socketMock.mockImplementation(() => ({
      snapshot: spymasterSnapshot,
      status: "open",
      sendAction: sendActionMock,
      error: null,
    }));
    rerender(
      <CodenamesRoomClient
        roomId="room-1"
        initialSnapshot={spymasterSnapshot}
      />,
    );

    expect(screen.queryByRole("button", { name: "Word 2" })).toBeNull();
    expect(screen.getByText("Word 2")).toBeTruthy();
  });

  it("agrees on a selected card, shows agreed players, and disables afterwards", async () => {
    const user = userEvent.setup();
    const snapshot = makePlayingSnapshot({
      isSpymaster: false,
      selectedPosition: 1,
      agreed: false,
      agreedUserIds: ["u4"],
    });
    const { rerender } = renderClient(snapshot);

    expect(screen.getByText(/Agreed:.*Dana/)).toBeTruthy();
    const board = screen.getByRole("region", { name: "Board" });
    expect(
      board.querySelector('[data-position="1"]')?.getAttribute("data-selected"),
    ).toBe("true");

    const agree = screen.getByRole("button", {
      name: "Agree",
    }) as HTMLButtonElement;
    expect(agree.disabled).toBe(false);
    await user.click(agree);
    expect(sendActionMock).toHaveBeenCalledWith({ type: "agree" });

    const agreedSnapshot: RoomSnapshot = {
      ...snapshot,
      you: { ...snapshot.you, agreed: true },
      game: {
        ...snapshot.game!,
        agreedUserIds: ["u3", "u4"],
      },
    };
    socketMock.mockImplementation(() => ({
      snapshot: agreedSnapshot,
      status: "open",
      sendAction: sendActionMock,
      error: null,
    }));
    rerender(
      <CodenamesRoomClient
        roomId="room-1"
        initialSnapshot={agreedSnapshot}
      />,
    );

    expect(
      (screen.getByRole("button", { name: "Agree" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("shows waiting state to the inactive team's guesser", () => {
    renderClient(
      makePlayingSnapshot({
        youTeam: "blue",
        isSpymaster: false,
        activeTeam: "red",
      }),
    );

    expect(screen.getByText(/Waiting for Red team/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Word 2" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Agree" })).toBeNull();
  });
});

describe("Finished view", () => {
  it("shows the winner, full colored board, play again, and leave", async () => {
    const user = userEvent.setup();
    const fetchMock = stubLeaveFetch();
    renderClient(makeFinishedSnapshot());

    expect(screen.getByText(/Red team wins/i)).toBeTruthy();
    const board = screen.getByRole("region", { name: "Board" });
    expect(board.querySelectorAll("[data-color]")).toHaveLength(25);
    expect(
      board.querySelector('[data-position="23"]')?.getAttribute("data-color"),
    ).toBe("black");

    await user.click(screen.getByRole("button", { name: "Play again" }));
    expect(sendActionMock).toHaveBeenCalledWith({ type: "play_again" });

    await user.click(screen.getByRole("button", { name: "Leave room" }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/games");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/codenames/rooms/room-1/leave" &&
          (init?.method ?? "GET").toUpperCase() === "POST",
      ),
    ).toBe(true);
  });
});

describe("Socket status and errors", () => {
  it("shows connection status and error and disables action controls while disconnected", () => {
    const snapshot = makeWaitingSnapshot();
    socketMock.mockImplementation(() => ({
      snapshot,
      status: "reconnecting",
      sendAction: sendActionMock,
      error: "Invalid message",
    }));
    renderClient(snapshot);

    expect(screen.getByRole("status").textContent).toContain("reconnecting");
    expect(screen.getByRole("alert").textContent).toContain("Invalid message");
    expect(
      (
        screen.getByRole("button", {
          name: "Randomize teams",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});

describe("RoomPage guard", () => {
  const ROOM_UUID = "00000000-0000-0000-0000-000000000001";
  const member = {
    id: "u1",
    email: "member@example.com",
    name: "Member",
    nickname: null,
    image: null,
    role: "member" as const,
  };

  it("redirects to /games when the room snapshot is unavailable", async () => {
    requireMemberMock.mockResolvedValue(member);
    getRoomSnapshotMock.mockResolvedValue(null);

    await expect(
      RoomPage({ params: Promise.resolve({ roomId: ROOM_UUID }) }),
    ).rejects.toThrow("REDIRECT:/games");
    expect(connectionMock).toHaveBeenCalled();
    expect(getRoomSnapshotMock).toHaveBeenCalledWith("u1", ROOM_UUID);
    expect(redirectMock).toHaveBeenCalledWith("/games");
  });

  it("redirects to /games for a malformed room id without querying a snapshot", async () => {
    requireMemberMock.mockResolvedValue(member);

    await expect(
      RoomPage({ params: Promise.resolve({ roomId: "room-1" }) }),
    ).rejects.toThrow("REDIRECT:/games");
    expect(getRoomSnapshotMock).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith("/games");
  });

  it("renders the app header and room client for members", async () => {
    requireMemberMock.mockResolvedValue(member);
    getRoomSnapshotMock.mockResolvedValue(makeWaitingSnapshot());

    render(await RoomPage({ params: Promise.resolve({ roomId: ROOM_UUID }) }));

    expect(screen.getByTestId("app-header").textContent).toContain("u1");
    expect(screen.getByRole("region", { name: "Red team" })).toBeTruthy();
  });
});
