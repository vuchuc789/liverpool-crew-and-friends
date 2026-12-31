// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pushMock, refreshMock, performSignOutMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  performSignOutMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

vi.mock("@/app/sign-out-button", () => ({
  performSignOut: performSignOutMock,
}));

import { UserMenu } from "@/app/user-menu";

beforeEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
  performSignOutMock.mockReset();
  performSignOutMock.mockResolvedValue(null);
});

describe("UserMenu", () => {
  it("shows the user name and puts sign out in the dropdown", async () => {
    const user = userEvent.setup();
    render(<UserMenu name="Member User" />);

    await user.click(screen.getByRole("button", { name: "Member User" }));
    expect(
      screen.getByRole("link", { name: "Set nickname" }).getAttribute("href"),
    ).toBe("/profile");
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(performSignOutMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("shows an error and keeps the menu open when sign out fails", async () => {
    performSignOutMock.mockResolvedValue("Unable to sign out. Please try again.");
    const user = userEvent.setup();
    render(<UserMenu name="Member User" />);

    await user.click(screen.getByRole("button", { name: "Member User" }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(
      await screen.findByText("Unable to sign out. Please try again."),
    ).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
