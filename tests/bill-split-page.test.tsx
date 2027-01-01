// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillSplitSnapshot } from "@/lib/bill-splitter/types";

const {
  connectionMock,
  redirectMock,
  requireMemberMock,
  getSnapshotForUserMock,
} = vi.hoisted(() => ({
  connectionMock: vi.fn(async () => undefined),
  redirectMock: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
  requireMemberMock: vi.fn(),
  getSnapshotForUserMock: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/authz", () => ({
  requireMember: requireMemberMock,
}));

vi.mock("@/lib/bill-splitter/store", () => ({
  getSnapshotForUser: getSnapshotForUserMock,
}));

vi.mock("@/app/app-header", () => ({
  AppHeader: ({ user }: { user: { id: string } }) => (
    <header data-testid="app-header">{user.id}</header>
  ),
}));

vi.mock("@/app/tools/bill-splitter/[splitId]/bill-split-client", () => ({
  BillSplitClient: ({
    initialSnapshot,
  }: {
    initialSnapshot: BillSplitSnapshot;
  }) => (
    <div data-testid="bill-split-client">{initialSnapshot.group.name}</div>
  ),
}));

import BillSplitDetailPage from "@/app/tools/bill-splitter/[splitId]/page";

const SPLIT_UUID = "00000000-0000-0000-0000-000000000001";

const member = {
  id: "u1",
  email: "member@example.com",
  name: "Member",
  nickname: null,
  image: null,
  role: "member" as const,
};

function makeSnapshot(): BillSplitSnapshot {
  return {
    group: {
      id: SPLIT_UUID,
      name: "Dinner",
      ownerId: "u1",
      createdAt: "2027-01-01T10:00:00.000Z",
      updatedAt: "2027-01-01T10:00:00.000Z",
      participants: [{ id: "u1", name: "Member", nickname: null }],
    },
    entries: [],
    balances: [{ userId: "u1", balancePence: 0 }],
    settlements: [],
    viewer: {
      id: "u1",
      role: "member",
      isParticipant: true,
      canManageGroup: true,
      canAddEntry: true,
      canManageParticipants: true,
    },
  };
}

beforeEach(() => {
  connectionMock.mockClear();
  redirectMock.mockClear();
  requireMemberMock.mockReset();
  getSnapshotForUserMock.mockReset();
});

describe("BillSplitDetailPage guard", () => {
  it("redirects signed-out visitors to /login", async () => {
    requireMemberMock.mockImplementation(async () => {
      throw new Error("REDIRECT:/login");
    });

    await expect(
      BillSplitDetailPage({ params: Promise.resolve({ splitId: SPLIT_UUID }) }),
    ).rejects.toThrow("REDIRECT:/login");
    expect(connectionMock).toHaveBeenCalled();
    expect(getSnapshotForUserMock).not.toHaveBeenCalled();
  });

  it("redirects guests to /pending", async () => {
    requireMemberMock.mockImplementation(async () => {
      throw new Error("REDIRECT:/pending");
    });

    await expect(
      BillSplitDetailPage({ params: Promise.resolve({ splitId: SPLIT_UUID }) }),
    ).rejects.toThrow("REDIRECT:/pending");
    expect(getSnapshotForUserMock).not.toHaveBeenCalled();
  });

  it("redirects to /tools/bill-splitter for a malformed split id without calling the store", async () => {
    requireMemberMock.mockResolvedValue(member);

    await expect(
      BillSplitDetailPage({ params: Promise.resolve({ splitId: "split-1" }) }),
    ).rejects.toThrow("REDIRECT:/tools/bill-splitter");
    expect(getSnapshotForUserMock).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith("/tools/bill-splitter");
  });

  it("redirects to /tools/bill-splitter when the snapshot is unavailable", async () => {
    requireMemberMock.mockResolvedValue(member);
    getSnapshotForUserMock.mockResolvedValue(null);

    await expect(
      BillSplitDetailPage({ params: Promise.resolve({ splitId: SPLIT_UUID }) }),
    ).rejects.toThrow("REDIRECT:/tools/bill-splitter");
    expect(getSnapshotForUserMock).toHaveBeenCalledWith(member, SPLIT_UUID);
    expect(redirectMock).toHaveBeenCalledWith("/tools/bill-splitter");
  });

  it("renders the app header and client with the snapshot for members", async () => {
    requireMemberMock.mockResolvedValue(member);
    getSnapshotForUserMock.mockResolvedValue(makeSnapshot());

    render(
      await BillSplitDetailPage({
        params: Promise.resolve({ splitId: SPLIT_UUID }),
      }),
    );

    expect(screen.getByTestId("app-header").textContent).toContain("u1");
    expect(screen.getByTestId("bill-split-client").textContent).toBe(
      "Dinner",
    );
  });
});
