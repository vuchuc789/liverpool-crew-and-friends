// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BillSplitSnapshot } from "@/lib/bill-splitter/types";

import { BillSplitClient } from "@/app/tools/bill-splitter/[splitId]/bill-split-client";

const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
}));

function makeSnapshot(
  overrides: Partial<BillSplitSnapshot> = {},
): BillSplitSnapshot {
  return {
    group: {
      id: "00000000-0000-0000-0000-000000000001",
      name: "Dinner",
      ownerId: "u1",
      createdAt: "2027-01-01T10:00:00.000Z",
      updatedAt: "2027-01-01T10:00:00.000Z",
      participants: [
        { id: "u1", name: "Alice", nickname: "Ali" },
        { id: "u2", name: "Bob", nickname: null },
        { id: "u3", name: "Cara", nickname: null },
      ],
    },
    entries: [
      {
        id: "e1",
        paidById: "u2",
        involvedUserIds: ["u1", "u2", "u3"],
        amountPence: 3000,
        note: "Pizza",
        createdById: "u2",
        createdAt: "2027-01-01T10:00:00.000Z",
        updatedAt: "2027-01-01T10:00:00.000Z",
      },
      {
        id: "e2",
        paidById: "u1",
        involvedUserIds: ["u1", "u3"],
        amountPence: 1250,
        note: "Tickets",
        createdById: "u1",
        createdAt: "2027-01-01T10:05:00.000Z",
        updatedAt: "2027-01-02T09:00:00.000Z",
      },
    ],
    balances: [
      { userId: "u1", balancePence: 1250 },
      { userId: "u2", balancePence: -1250 },
      { userId: "u3", balancePence: 0 },
    ],
    settlements: [
      { fromUserId: "u2", toUserId: "u1", amountPence: 1250 },
    ],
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

describe("BillSplitClient", () => {
  it("renders group, owner, people, entries, balances, and transfers", () => {
    render(<BillSplitClient initialSnapshot={makeSnapshot()} />);

    const backLink = screen.getByRole("link", {
      name: "← Back to bill splitter",
    });
    expect(backLink.getAttribute("href")).toBe("/tools/bill-splitter");

    expect(
      screen.getByRole("heading", { level: 1, name: "Dinner" }),
    ).toBeTruthy();
    expect(screen.getByText("Owner: Ali")).toBeTruthy();

    const people = screen.getByRole("region", { name: "People" });
    expect(within(people).getByText("Ali")).toBeTruthy();
    expect(within(people).getByText("Bob")).toBeTruthy();
    expect(within(people).getByText("Cara")).toBeTruthy();
    expect(within(people).getByText("Owner")).toBeTruthy();
    expect(within(people).queryByText("Alice")).toBeNull();

    const additions = screen.getByRole("region", { name: "Additions" });
    expect(within(additions).getByText("Pizza")).toBeTruthy();
    expect(within(additions).getByText("£30.00")).toBeTruthy();
    expect(within(additions).getByText("£12.50")).toBeTruthy();
    expect(within(additions).getByText("Paid by Bob")).toBeTruthy();
    expect(within(additions).getByText("For Ali, Bob, Cara")).toBeTruthy();
    expect(within(additions).getByText("Tickets")).toBeTruthy();
    expect(within(additions).getByText("Paid by Ali")).toBeTruthy();
    expect(within(additions).getByText("For Ali, Cara")).toBeTruthy();
    expect(within(additions).getAllByText("Added 2027-01-01")).toHaveLength(2);
    expect(within(additions).getByText("Edited 2027-01-02")).toBeTruthy();

    const balances = screen.getByRole("region", { name: "Balances" });
    expect(within(balances).getByText("Ali is owed £12.50")).toBeTruthy();
    expect(within(balances).getByText("Bob owes £12.50")).toBeTruthy();
    expect(within(balances).getByText("Cara is settled up")).toBeTruthy();

    const settlement = screen.getByRole("region", {
      name: "Suggested transfers",
    });
    expect(
      within(settlement).getByText("Bob pays Ali £12.50"),
    ).toBeTruthy();
  });

  it("renders empty additions and settled-up states", () => {
    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          entries: [],
          balances: [
            { userId: "u1", balancePence: 0 },
            { userId: "u2", balancePence: 0 },
          ],
          settlements: [],
        })}
      />,
    );

    expect(screen.getByText("No additions yet.")).toBeTruthy();
    expect(screen.getByText("All settled up.")).toBeTruthy();
    expect(screen.getByText("Ali is settled up")).toBeTruthy();
    expect(screen.getByText("Bob is settled up")).toBeTruthy();
  });

  it("uses participant balances to label owes vs owed", () => {
    render(
      <BillSplitClient
        initialSnapshot={makeSnapshot({
          balances: [
            { userId: "u2", balancePence: 2500 },
            { userId: "u3", balancePence: -2500 },
          ],
          settlements: [
            { fromUserId: "u3", toUserId: "u2", amountPence: 2500 },
          ],
        })}
      />,
    );

    const balances = screen.getByRole("region", { name: "Balances" });
    expect(within(balances).getByText("Bob is owed £25.00")).toBeTruthy();
    expect(within(balances).getByText("Cara owes £25.00")).toBeTruthy();

    const settlement = screen.getByRole("region", {
      name: "Suggested transfers",
    });
    expect(
      within(settlement).getByText("Cara pays Bob £25.00"),
    ).toBeTruthy();
  });
});
