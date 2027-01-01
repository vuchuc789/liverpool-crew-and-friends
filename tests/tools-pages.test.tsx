// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/roles";

const { connectionMock, redirectMock, getSessionMock } = vi.hoisted(() => ({
  connectionMock: vi.fn(),
  redirectMock: vi.fn(),
  getSessionMock: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/lib/auth-server", () => ({
  getAuth: () => ({ api: { getSession: getSessionMock } }),
}));

vi.mock("@/app/app-header", () => ({
  AppHeader: ({ user }: { user: { email: string } }) => (
    <header data-testid="app-header">{user.email}</header>
  ),
}));

vi.mock("@/app/tools/bill-splitter/bill-splitter-lobby", () => ({
  BillSplitterLobby: () => <div data-testid="bill-splitter-lobby" />,
}));

import BillSplitterPage from "@/app/tools/bill-splitter/page";
import ToolsPage from "@/app/tools/page";

function setSession(role: Role | null) {
  if (role === null) {
    getSessionMock.mockResolvedValue(null);
    return;
  }
  getSessionMock.mockResolvedValue({
    user: {
      id: `${role}-1`,
      email: `${role}@example.com`,
      name: role,
      image: null,
      role,
    },
  });
}

beforeEach(() => {
  connectionMock.mockReset();
  connectionMock.mockResolvedValue(undefined);
  redirectMock.mockReset();
  redirectMock.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
  getSessionMock.mockReset();
});

describe("tools page guard", () => {
  it("redirects signed-out visitors to /login", async () => {
    setSession(null);

    await expect(ToolsPage()).rejects.toThrow("REDIRECT:/login");
    expect(screen.queryByTestId("app-header")).toBeNull();
  });

  it("redirects guests to /pending", async () => {
    setSession("guest");

    await expect(ToolsPage()).rejects.toThrow("REDIRECT:/pending");
    expect(screen.queryByTestId("app-header")).toBeNull();
  });

  it("renders the header and bill splitter link for members", async () => {
    setSession("member");

    render(await ToolsPage());

    expect(screen.getByTestId("app-header").textContent).toContain(
      "member@example.com",
    );
    expect(
      screen
        .getByRole("link", {
          name: /Bill splitter.*Split shared costs evenly and settle up\./,
        })
        .getAttribute("href"),
    ).toBe("/tools/bill-splitter");
  });
});

describe("bill splitter page guard", () => {
  it("redirects signed-out visitors to /login", async () => {
    setSession(null);

    await expect(BillSplitterPage()).rejects.toThrow("REDIRECT:/login");
    expect(screen.queryByTestId("bill-splitter-lobby")).toBeNull();
  });

  it("redirects guests to /pending", async () => {
    setSession("guest");

    await expect(BillSplitterPage()).rejects.toThrow("REDIRECT:/pending");
    expect(screen.queryByTestId("bill-splitter-lobby")).toBeNull();
  });

  it("renders the header and lobby for members", async () => {
    setSession("member");

    render(await BillSplitterPage());

    expect(screen.getByTestId("app-header").textContent).toContain(
      "member@example.com",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Bill splitter" }),
    ).toBeTruthy();
    expect(screen.getByTestId("bill-splitter-lobby")).toBeTruthy();
  });

  it("renders the header and lobby for admins", async () => {
    setSession("admin");

    render(await BillSplitterPage());

    expect(screen.getByTestId("app-header").textContent).toContain(
      "admin@example.com",
    );
    expect(screen.getByTestId("bill-splitter-lobby")).toBeTruthy();
  });
});
