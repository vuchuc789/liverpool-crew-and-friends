// @vitest-environment jsdom
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  BillSplitEntry,
  BillSplitSnapshot,
} from "@/lib/bill-splitter/types";

import { BillSplitClient } from "@/app/tools/bill-splitter/[splitId]/bill-split-client";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

const participants = [
  { id: "owner", name: "Owner", nickname: null },
  { id: "adder", name: "Adder", nickname: null },
  { id: "payer", name: "Pat", nickname: null },
];

const firstEntry: BillSplitEntry = {
  id: "entry-1",
  paidById: "payer",
  involvedUserIds: ["owner", "adder", "payer"],
  amountPence: 1250,
  note: "Pizza",
  createdById: "adder",
  createdAt: "2027-01-01T10:00:00.000Z",
  updatedAt: "2027-01-01T10:00:00.000Z",
};

const secondEntry: BillSplitEntry = {
  id: "entry-2",
  paidById: "adder",
  involvedUserIds: ["owner", "adder"],
  amountPence: 3000,
  note: "Tickets",
  createdById: "payer",
  createdAt: "2027-01-01T10:05:00.000Z",
  updatedAt: "2027-01-01T10:05:00.000Z",
};

function makeSnapshot(
  overrides: Partial<BillSplitSnapshot> = {},
  entries: BillSplitEntry[] = [firstEntry, secondEntry],
): BillSplitSnapshot {
  return {
    group: {
      id: "split-1",
      name: "Dinner",
      ownerId: "owner",
      createdAt: "2027-01-01T10:00:00.000Z",
      updatedAt: "2027-01-01T10:00:00.000Z",
      participants,
    },
    entries,
    balances: [
      { userId: "owner", balancePence: -1250 },
      { userId: "adder", balancePence: 500 },
      { userId: "payer", balancePence: 750 },
    ],
    settlements: [{ fromUserId: "owner", toUserId: "payer", amountPence: 750 }],
    viewer: {
      id: "adder",
      role: "member",
      isParticipant: true,
      canManageGroup: false,
      canAddEntry: true,
      canManageParticipants: false,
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BillSplitClient entry management", () => {
  it("shows edit/delete only to owner, entry creator, or admin", () => {
    const { unmount } = render(
      <BillSplitClient initialSnapshot={makeSnapshot()} />,
    );
    expect(screen.getByRole("button", { name: "Edit Pizza" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Pizza" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit Tickets" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete Tickets" })).toBeNull();
    unmount();

    const ownerView = render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            id: "owner",
            role: "member",
            isParticipant: true,
            canManageGroup: true,
            canAddEntry: true,
            canManageParticipants: true,
          },
        })}
      />,
    );
    expect(screen.getByRole("button", { name: "Edit Pizza" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit Tickets" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Tickets" })).toBeTruthy();
    ownerView.unmount();

    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          viewer: {
            id: "admin",
            role: "admin",
            isParticipant: false,
            canManageGroup: true,
            canAddEntry: true,
            canManageParticipants: true,
          },
        })}
      />,
    );
    expect(screen.getByRole("button", { name: "Edit Pizza" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit Tickets" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete Tickets" })).toBeTruthy();
  });

  it("adds an entry on another participant's behalf and updates the snapshot", async () => {
    const user = userEvent.setup();
    const addedEntry: BillSplitEntry = {
      id: "entry-3",
      paidById: "payer",
      involvedUserIds: ["adder"],
      amountPence: 1250,
      note: "Taxi",
      createdById: "adder",
      createdAt: "2027-01-01T10:10:00.000Z",
      updatedAt: "2027-01-01T10:10:00.000Z",
    };
    const fetchMock = stubFetch((method, url) => {
      if (
        method === "POST" &&
        url === "/api/bill-splitter/groups/split-1/entries"
      ) {
        return jsonResponse(
          { snapshot: makeSnapshot({}, [...makeSnapshot().entries, addedEntry]) },
          201,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    expect(
      (screen.getByLabelText("Payer") as HTMLSelectElement).value,
    ).toBe("adder");
    const involved = screen.getByRole("group", { name: "Involved" });
    for (const participant of participants) {
      const checkbox = within(involved).getByRole("checkbox", {
        name: participant.name,
      }) as HTMLInputElement;
      expect(checkbox.checked).toBe(true);
    }

    await user.selectOptions(screen.getByLabelText("Payer"), "payer");
    await user.click(
      within(involved).getByRole("checkbox", { name: "Owner" }),
    );
    await user.click(
      within(involved).getByRole("checkbox", { name: "Pat" }),
    );
    await user.type(screen.getByLabelText("Amount (£)"), "12.50");
    await user.type(screen.getByLabelText("Note"), "Taxi");
    await user.click(screen.getByRole("button", { name: "Add addition" }));

    expect(await screen.findByText("Taxi")).toBeTruthy();
    const call = writeCall(
      fetchMock,
      "POST",
      "/api/bill-splitter/groups/split-1/entries",
    );
    expect(call).toBeTruthy();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      paidById: "payer",
      involvedUserIds: ["adder"],
      amountPence: 1250,
      note: "Taxi",
    });

    expect((screen.getByLabelText("Amount (£)") as HTMLInputElement).value).toBe(
      "",
    );
    expect((screen.getByLabelText("Payer") as HTMLSelectElement).value).toBe(
      "adder",
    );
  });

  it("rejects an invalid amount client-side without calling fetch", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch(() => jsonResponse({ error: "unexpected" }, 500));

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.type(screen.getByLabelText("Amount (£)"), "12.345");
    await user.type(screen.getByLabelText("Note"), "Bad amount");
    await user.click(screen.getByRole("button", { name: "Add addition" }));

    expect(screen.getByRole("alert").textContent).toBe(
      "Enter a valid amount in pounds",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("edits an entry and closes the editor", async () => {
    const user = userEvent.setup();
    const updatedEntry: BillSplitEntry = {
      ...firstEntry,
      amountPence: 2000,
      note: "Updated",
    };
    const fetchMock = stubFetch((method, url) => {
      if (
        method === "PATCH" &&
        url === "/api/bill-splitter/groups/split-1/entries/entry-1"
      ) {
        return jsonResponse({
          snapshot: makeSnapshot({}, [updatedEntry, secondEntry]),
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.click(screen.getByRole("button", { name: "Edit Pizza" }));
    expect(
      (screen.getByLabelText("Amount (£)") as HTMLInputElement).value,
    ).toBe("12.50");
    expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe(
      "Pizza",
    );

    await user.clear(screen.getByLabelText("Amount (£)"));
    await user.type(screen.getByLabelText("Amount (£)"), "20");
    await user.clear(screen.getByLabelText("Note"));
    await user.type(screen.getByLabelText("Note"), "Updated");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Updated")).toBeTruthy();
    const call = writeCall(
      fetchMock,
      "PATCH",
      "/api/bill-splitter/groups/split-1/entries/entry-1",
    );
    expect(call).toBeTruthy();
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      paidById: "payer",
      involvedUserIds: ["owner", "adder", "payer"],
      amountPence: 2000,
      note: "Updated",
    });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    });
    expect(screen.getByText("Tickets")).toBeTruthy();
  });

  it("confirms before deleting and does not fetch on cancel", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url) => {
      if (
        method === "DELETE" &&
        url === "/api/bill-splitter/groups/split-1/entries/entry-1"
      ) {
        return jsonResponse({
          snapshot: makeSnapshot({}, [secondEntry]),
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.click(screen.getByRole("button", { name: "Delete Pizza" }));
    const dialog = screen.getByRole("dialog", {
      name: "Delete this addition?",
    });
    expect(within(dialog).getByRole("button", { name: "Delete addition" })).toBeTruthy();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete Pizza" }));
    const confirmDialog = screen.getByRole("dialog", {
      name: "Delete this addition?",
    });
    await user.click(
      within(confirmDialog).getByRole("button", { name: "Delete addition" }),
    );

    await waitFor(() => {
      expect(screen.queryByText("Pizza")).toBeNull();
    });
    expect(
      writeCall(
        fetchMock,
        "DELETE",
        "/api/bill-splitter/groups/split-1/entries/entry-1",
      ),
    ).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Tickets")).toBeTruthy();
  });

  it("shows entry delete failure inside the open dialog without losing the entry", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (
        method === "DELETE" &&
        url === "/api/bill-splitter/groups/split-1/entries/entry-1"
      ) {
        return jsonResponse({ error: "Addition could not be deleted" }, 409);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.click(screen.getByRole("button", { name: "Delete Pizza" }));
    const dialog = screen.getByRole("dialog", {
      name: "Delete this addition?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Delete addition" }),
    );

    expect((await within(dialog).findByRole("alert")).textContent).toBe(
      "Addition could not be deleted",
    );
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(
      screen.getByRole("dialog", { name: "Delete this addition?" }),
    ).toBeTruthy();
    expect(screen.getByText("Pizza")).toBeTruthy();
    expect(screen.getByText("Tickets")).toBeTruthy();
    expect(screen.getByText("£12.50")).toBeTruthy();
  });

  it("shows server errors without losing current entries", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (
        method === "POST" &&
        url === "/api/bill-splitter/groups/split-1/entries"
      ) {
        return jsonResponse(
          { error: "This addition conflicts with existing data" },
          409,
        );
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    await user.type(screen.getByLabelText("Amount (£)"), "5");
    await user.type(screen.getByLabelText("Note"), "Broken");
    await user.click(screen.getByRole("button", { name: "Add addition" }));

    expect(
      await screen.findByText("This addition conflicts with existing data"),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      "This addition conflicts with existing data",
    );
    expect(screen.getByText("Pizza")).toBeTruthy();
    expect(screen.getByText("Tickets")).toBeTruthy();
    expect(screen.queryByText("Broken")).toBeNull();
  });
});
