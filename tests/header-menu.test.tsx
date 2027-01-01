// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  pushMock,
  refreshMock,
  signOutMock,
  performSignOutMock,
  pathnameMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  signOutMock: vi.fn(),
  performSignOutMock: vi.fn(),
  pathnameMock: vi.fn(() => "/"),
}));

vi.mock("next/navigation", () => ({
  usePathname: pathnameMock,
  useRouter: () => ({
    push: pushMock,
    refresh: refreshMock,
  }),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut: signOutMock },
}));

vi.mock("@/app/sign-out-button", () => ({
  performSignOut: performSignOutMock,
}));

import { HeaderMenu } from "@/app/header-menu";

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
  signOutMock.mockReset();
  performSignOutMock.mockReset();
  performSignOutMock.mockResolvedValue(null);
  pathnameMock.mockReset();
  pathnameMock.mockReturnValue("/");
});

describe("HeaderMenu", () => {
  it("shows the name, separators, gallery, games, nickname, and sign out in order", async () => {
    const user = userEvent.setup();
    render(<HeaderMenu name="Nick" />);

    await user.click(screen.getByRole("button", { name: "Menu" }));
    const menu = screen.getByRole("menu", { name: "Menu options" });

    expect(within(menu).getByText("Nick")).toBeTruthy();
    expect(within(menu).getAllByRole("separator")).toHaveLength(2);
    expect(
      within(menu).getByRole("menuitem", { name: "Gallery" }).getAttribute("href"),
    ).toBe("/");
    expect(
      within(menu).getByRole("menuitem", { name: "Games" }).getAttribute("href"),
    ).toBe("/games");
    expect(
      within(menu).getByRole("menuitem", { name: "Tools" }).getAttribute("href"),
    ).toBe("/tools");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Gallery", "Games", "Tools", "Set nickname", "Sign out"]);
    expect(within(menu).queryByText("Soon")).toBeNull();
    expect(
      within(menu)
        .getByRole("menuitem", { name: "Set nickname" })
        .getAttribute("href"),
    ).toBe("/profile");
    expect(
      within(menu).getByRole("menuitem", { name: "Sign out" }),
    ).toBeTruthy();
  });

  it("offers sign out as a menu option for small screens", async () => {
    const user = userEvent.setup();
    render(<HeaderMenu name="Nick" />);

    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(performSignOutMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("shows Tools as the current label on /tools routes", () => {
    pathnameMock.mockReturnValue("/tools/bill-splitter");
    render(<HeaderMenu name="Nick" />);
    expect(screen.getByRole("button", { name: "Menu" }).textContent).toContain(
      "Tools",
    );
  });

  it("shows an error and does not navigate when sign out fails", async () => {
    performSignOutMock.mockResolvedValue("Unable to sign out. Please try again.");
    const user = userEvent.setup();
    render(<HeaderMenu name="Nick" />);

    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(
      await screen.findByText("Unable to sign out. Please try again."),
    ).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
