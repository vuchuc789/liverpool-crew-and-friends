// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";

vi.mock("@/app/sign-out-button", () => ({
  SignOutButton: () => <button type="button">Sign out</button>,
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

    const addLink = screen.getByRole("link", { name: "Add a memory" });
    expect(addLink.getAttribute("href")).toBe("/manage");
    expect(screen.getByRole("link", { name: "Gallery" }).getAttribute("href")).toBe(
      "/",
    );
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(screen.getByText("Member User")).toBeTruthy();
    expect(screen.getByText("member@example.com")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("shows the users link to admins", () => {
    render(
      <AppHeader
        user={makeUser({
          email: "admin@example.com",
          name: "Admin User",
          role: "admin",
        })}
      />,
    );

    expect(
      screen.getByRole("link", { name: "Add a memory" }).getAttribute("href"),
    ).toBe("/manage");
    expect(
      screen.getByRole("link", { name: "Users" }).getAttribute("href"),
    ).toBe("/admin/users");
  });
});
