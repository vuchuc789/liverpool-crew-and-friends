// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  BillSplitMember,
  BillSplitSnapshot,
} from "@/lib/bill-splitter/types";

import { BillSplitClient } from "@/app/tools/bill-splitter/[splitId]/bill-split-client";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const members: BillSplitMember[] = [
  { id: "u1", name: "Alice", nickname: "Ali" },
  { id: "u2", name: "Bob", nickname: null },
  { id: "u4", name: "Dana", nickname: null },
];

function makeSnapshot(
  overrides: Partial<BillSplitSnapshot> = {},
): BillSplitSnapshot {
  return {
    group: {
      id: "split-1",
      name: "Trip",
      ownerId: "u1",
      createdAt: "2027-01-01T10:00:00.000Z",
      updatedAt: "2027-01-01T10:00:00.000Z",
      participants: [
        { id: "u1", name: "Alice", nickname: "Ali" },
        { id: "u2", name: "Bob", nickname: null },
      ],
    },
    entries: [],
    balances: [
      { userId: "u1", balancePence: 0 },
      { userId: "u2", balancePence: 0 },
    ],
    settlements: [],
    viewer: {
      id: "u1",
      role: "member",
      isParticipant: true,
      canManageGroup: true,
      canAddEntry: true,
      canManageParticipants: true,
    },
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

function writeCall(
  fetchMock: ReturnType<typeof stubFetch>,
  method: string,
  url: string,
) {
  return fetchMock.mock.calls.find(
    ([input, init]) =>
      String(input) === url &&
      (init?.method ?? "GET").toUpperCase() === method,
  );
}

beforeEach(() => {
  pushMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BillSplitClient group and participant management", () => {
  it("hides group and participant management from non-owner participants", () => {
    const fetchMock = stubFetch(() => jsonResponse({ error: "unexpected" }, 500));
    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            id: "u2",
            role: "member",
            isParticipant: true,
            canManageGroup: false,
            canAddEntry: true,
            canManageParticipants: false,
          },
        })}
      />,
    );

    expect(screen.queryByRole("button", { name: "Rename split" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete split" })).toBeNull();
    expect(screen.queryByLabelText("Add participant")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add person" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Bob" })).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renames the split inline", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "PATCH" && url === "/api/bill-splitter/groups/split-1") {
        const renamed = makeSnapshot({
          group: {
            ...makeSnapshot().group,
            name: (body as { name: string }).name,
          },
          viewer: {
            ...makeSnapshot().viewer,
            canManageParticipants: false,
          },
        });
        return jsonResponse({ snapshot: renamed });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            ...makeSnapshot().viewer,
            canManageParticipants: false,
          },
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Rename split" }));
    const input = screen.getByLabelText("Split name") as HTMLInputElement;
    expect(input.value).toBe("Trip");
    await user.clear(input);
    await user.type(input, "Dinner");
    await user.click(screen.getByRole("button", { name: "Save name" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Dinner" }),
    ).toBeTruthy();
    const call = writeCall(
      fetchMock,
      "PATCH",
      "/api/bill-splitter/groups/split-1",
    );
    expect(call).toBeTruthy();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({ name: "Dinner" });
  });

  it("deletes the split after confirmation and returns to lobby", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (method === "DELETE" && url === "/api/bill-splitter/groups/split-1") {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            ...makeSnapshot().viewer,
            canManageParticipants: false,
          },
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete split" }));
    let dialog = screen.getByRole("dialog", { name: "Delete this split?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete split" }));
    dialog = screen.getByRole("dialog", { name: "Delete this split?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete split" }));

    await waitFor(() => {
      expect(
        writeCall(
          fetchMock,
          "DELETE",
          "/api/bill-splitter/groups/split-1",
        ),
      ).toBeTruthy();
      expect(pushMock).toHaveBeenCalledWith("/tools/bill-splitter");
    });
  });

  it("adds an available member and removes an unreferenced participant", async () => {
    const user = userEvent.setup();
    const withDana = makeSnapshot({
      group: {
        ...makeSnapshot().group,
        participants: [
          ...makeSnapshot().group.participants,
          { id: "u4", name: "Dana", nickname: null },
        ],
      },
    });
    const withoutBob = makeSnapshot({
      group: {
        ...makeSnapshot().group,
        participants: [
          { id: "u1", name: "Alice", nickname: "Ali" },
          { id: "u4", name: "Dana", nickname: null },
        ],
      },
    });
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/members") {
        return jsonResponse({ members });
      }
      if (
        method === "POST" &&
        url === "/api/bill-splitter/groups/split-1/participants"
      ) {
        return jsonResponse({ snapshot: withDana }, 201);
      }
      if (
        method === "DELETE" &&
        url === "/api/bill-splitter/groups/split-1/participants/u2"
      ) {
        return jsonResponse({ snapshot: withoutBob });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    const select = (await screen.findByLabelText(
      "Add participant",
    )) as HTMLSelectElement;
    await waitFor(() => {
      expect(within(select).getByRole("option", { name: "Dana" })).toBeTruthy();
    });
    const optionNames = Array.from(select.options).map(
      (option) => option.textContent,
    );
    expect(optionNames).not.toContain("Ali");
    expect(optionNames).not.toContain("Bob");

    await user.selectOptions(select, "u4");
    await user.click(screen.getByRole("button", { name: "Add person" }));

    await screen.findByRole("button", { name: "Remove Dana" });
    expect(
      within(
        within(screen.getByRole("region", { name: "People" })).getByRole("list"),
      ).getByText("Dana"),
    ).toBeTruthy();
    const postCall = writeCall(
      fetchMock,
      "POST",
      "/api/bill-splitter/groups/split-1/participants",
    );
    expect(postCall).toBeTruthy();
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({ userId: "u4" });

    await user.click(screen.getByRole("button", { name: "Remove Bob" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove Bob" })).toBeNull();
    });
    expect(
      writeCall(
        fetchMock,
        "DELETE",
        "/api/bill-splitter/groups/split-1/participants/u2",
      ),
    ).toBeTruthy();
    const people = screen.getByRole("region", { name: "People" });
    const peopleList = within(people).getByRole("list");
    expect(within(peopleList).queryByText("Bob")).toBeNull();
    expect(within(peopleList).getByText("Dana")).toBeTruthy();
  });

  it("prunes removed participants from the open add form before submitting", async () => {
    const user = userEvent.setup();
    const withoutBob = makeSnapshot({
      group: {
        ...makeSnapshot().group,
        participants: [{ id: "u1", name: "Alice", nickname: "Ali" }],
      },
    });
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/members") {
        return jsonResponse({ members });
      }
      if (
        method === "DELETE" &&
        url === "/api/bill-splitter/groups/split-1/participants/u2"
      ) {
        return jsonResponse({ snapshot: withoutBob });
      }
      if (
        method === "POST" &&
        url === "/api/bill-splitter/groups/split-1/entries"
      ) {
        return jsonResponse({ snapshot: withoutBob }, 201);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.click(screen.getByRole("button", { name: "Remove Bob" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove Bob" })).toBeNull();
    });

    const involved = screen.getByRole("group", { name: "Involved" });
    expect(within(involved).queryByRole("checkbox", { name: "Bob" })).toBeNull();
    expect(
      (within(involved).getByRole("checkbox", { name: "Ali" }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    await user.type(screen.getByLabelText("Amount (£)"), "5");
    await user.type(screen.getByLabelText("Note"), "Snacks");
    await user.click(screen.getByRole("button", { name: "Add addition" }));

    await waitFor(() => {
      expect(
        writeCall(
          fetchMock,
          "POST",
          "/api/bill-splitter/groups/split-1/entries",
        ),
      ).toBeTruthy();
    });
    const postCall = writeCall(
      fetchMock,
      "POST",
      "/api/bill-splitter/groups/split-1/entries",
    );
    expect(JSON.parse(String(postCall?.[1]?.body))).toEqual({
      paidById: "u1",
      involvedUserIds: ["u1"],
      amountPence: 500,
      note: "Snacks",
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows delete failure feedback inside the confirmation dialog", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "DELETE" && url === "/api/bill-splitter/groups/split-1") {
        return jsonResponse({ error: "Split could not be deleted" }, 409);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            ...makeSnapshot().viewer,
            canManageParticipants: false,
          },
        })}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete split" }));
    const dialog = screen.getByRole("dialog", { name: "Delete this split?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete split" }));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Split could not be deleted",
    );
    expect(pushMock).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Delete this split?" }),
    ).toBeTruthy();
  });

  it("shows member-load and removal errors", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/members") {
        return jsonResponse({ error: "Members unavailable" }, 500);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    const first = render(<BillSplitClient initialSnapshot={makeSnapshot()} />);
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Members unavailable",
    );
    first.unmount();

    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/bill-splitter/members") {
        return jsonResponse({ members });
      }
      if (
        method === "DELETE" &&
        url === "/api/bill-splitter/groups/split-1/participants/u2"
      ) {
        return jsonResponse(
          { error: "Participant is referenced by entries" },
          409,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);
    await screen.findByLabelText("Add participant");
    await user.click(screen.getByRole("button", { name: "Remove Bob" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Participant is referenced by entries",
    );
    expect(screen.getByRole("button", { name: "Remove Bob" })).toBeTruthy();
    const people = screen.getByRole("region", { name: "People" });
    expect(within(people).getByText("Bob")).toBeTruthy();
  });
});
