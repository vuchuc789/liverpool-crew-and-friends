// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

vi.mock("@/app/sign-out-button", () => ({
  SignOutButton: ({ variant }: { variant?: string }) => (
    <span data-testid="sign-out" data-variant={variant}>
      Sign out
    </span>
  ),
  performSignOut: vi.fn(),
}));

vi.mock("@/app/theme-switcher", () => ({
  ThemeSwitcher: () => <div data-testid="theme-switcher" />,
}));

vi.mock("@/app/header-menu", () => ({
  HeaderMenu: () => (
    <select aria-label="Menu">
      <option value="/">Gallery</option>
    </select>
  ),
}));

import { AppHeader } from "@/app/app-header";

function makeUser(overrides: Partial<SessionUser>): SessionUser {
  return {
    id: "u1",
    email: "member@example.com",
    name: "Member User",
    image: null,
    role: "member",
    ...overrides,
  };
}

describe("AppHeader", () => {
  it("shows member navigation links, user details, and sign out", () => {
    render(<AppHeader user={makeUser({})} />);

    expect(screen.getByRole("link", { name: "Gallery" }).getAttribute("href")).toBe(
      "/",
    );
    expect(screen.queryByRole("link", { name: "Add a memory" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(document.querySelector('a[href="/manage"]')).toBeNull();
    expect(document.querySelector('a[href="/admin"]')).toBeNull();
    expect(screen.getByText("Member User")).toBeTruthy();
    expect(screen.getByText("member@example.com")).toBeTruthy();
    expect(screen.getByTestId("sign-out").getAttribute("data-variant")).toBe(
      "text",
    );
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
