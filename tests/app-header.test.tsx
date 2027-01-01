// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

const { pathnameMock } = vi.hoisted(() => ({
  pathnameMock: vi.fn(() => "/"),
}));

vi.mock("next/navigation", () => ({
  usePathname: pathnameMock,
}));

vi.mock("@/app/theme-switcher", () => ({
  ThemeSwitcher: () => <div data-testid="theme-switcher" />,
}));

vi.mock("@/app/user-menu", () => ({
  UserMenu: ({ name }: { name: string }) => (
    <div data-testid="user-menu">{name}</div>
  ),
}));

vi.mock("@/app/header-menu", () => ({
  HeaderMenu: ({ name }: { name: string }) => (
    <div data-testid="header-menu">{name}</div>
  ),
}));

import { AppHeader } from "@/app/app-header";

function makeUser(overrides: Partial<SessionUser>): SessionUser {
  return {
    id: "u1",
    email: "member@example.com",
    name: "Member User",
    nickname: null,
    image: null,
    role: "member",
    ...overrides,
  };
}

beforeEach(() => {
  pathnameMock.mockReset();
  pathnameMock.mockReturnValue("/");
});

describe("AppHeader", () => {
  it("highlights Gallery on the gallery route", () => {
    render(<AppHeader user={makeUser({})} />);

    const gallery = screen.getByRole("link", { name: "Gallery" });
    const games = screen.getByRole("link", { name: "Games" });
    const tools = screen.getByRole("link", { name: "Tools" });

    expect(gallery.getAttribute("aria-current")).toBe("page");
    expect(gallery.className.split(" ")).toContain("bg-pill");
    expect(games.getAttribute("aria-current")).toBeNull();
    expect(tools.getAttribute("aria-current")).toBeNull();
  });

  it.each([
    ["/games", "Games"],
    ["/games/codenames/room-1", "Games"],
    ["/tools", "Tools"],
    ["/tools/bill-splitter", "Tools"],
  ])("highlights %s for the matching nav item", (pathname, activeName) => {
    pathnameMock.mockReturnValue(pathname);
    render(<AppHeader user={makeUser({})} />);

    for (const name of ["Gallery", "Games", "Tools"]) {
      const link = screen.getByRole("link", { name });
      if (name === activeName) {
        expect(link.getAttribute("aria-current")).toBe("page");
        expect(link.className.split(" ")).toContain("bg-pill");
      } else {
        expect(link.getAttribute("aria-current")).toBeNull();
        expect(link.className.split(" ")).not.toContain("bg-pill");
      }
    }
  });

  it("does not highlight a section link on non-nav routes", () => {
    pathnameMock.mockReturnValue("/profile");
    render(<AppHeader user={makeUser({})} />);

    for (const name of ["Gallery", "Games", "Tools"]) {
      expect(
        screen.getByRole("link", { name }).getAttribute("aria-current"),
      ).toBeNull();
    }
  });

  it("shows member navigation links, user details, and sign out", () => {
    render(<AppHeader user={makeUser({})} />);

    expect(screen.getByRole("link", { name: "Gallery" }).getAttribute("href")).toBe(
      "/",
    );
    expect(screen.getByRole("link", { name: "Games" }).getAttribute("href")).toBe(
      "/games",
    );
    expect(screen.getByRole("link", { name: "Tools" }).getAttribute("href")).toBe(
      "/tools",
    );
    expect(screen.queryByText("Soon")).toBeNull();
    expect(screen.queryByRole("link", { name: "Add a memory" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(document.querySelector('a[href="/manage"]')).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    expect(screen.getByTestId("user-menu").textContent).toBe("Member User");
    expect(screen.queryByText("member@example.com")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out" })).toBeNull();
  });

  it("shows the nickname instead of the Google name when set", () => {
    render(<AppHeader user={makeUser({ nickname: "Nick" })} />);

    expect(screen.getByTestId("user-menu").textContent).toBe("Nick");
    expect(screen.getByTestId("header-menu").textContent).toBe("Nick");
  });

  it("does not expose admin or manage links to admins in the header", () => {
    render(
      <AppHeader
        user={makeUser({
          email: "admin@example.com",
          name: "Admin User",
          role: "admin",
        })}
      />,
    );

    expect(screen.queryByRole("link", { name: "Add a memory" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    expect(document.querySelector('a[href="/manage"]')).toBeNull();
  });
});
