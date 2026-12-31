// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pushMock, refreshMock, signOutMock, performSignOutMock } = vi.hoisted(
  () => ({
    pushMock: vi.fn(),
    refreshMock: vi.fn(),
    signOutMock: vi.fn(),
    performSignOutMock: vi.fn(),
  }),
);

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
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
});

describe("HeaderMenu", () => {
  it("navigates to the nickname page from the menu", async () => {
    const user = userEvent.setup();
    render(<HeaderMenu />);

    await user.selectOptions(screen.getByLabelText("Menu"), "/profile");

    expect(pushMock).toHaveBeenCalledWith("/profile");
  });

  it("offers sign out as a menu option for small screens", async () => {
    const user = userEvent.setup();
    render(<HeaderMenu />);

    await user.selectOptions(screen.getByLabelText("Menu"), "sign-out");

    expect(performSignOutMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("shows an error and does not navigate when sign out fails", async () => {
    performSignOutMock.mockResolvedValue("Unable to sign out. Please try again.");
    const user = userEvent.setup();
    render(<HeaderMenu />);

    await user.selectOptions(screen.getByLabelText("Menu"), "sign-out");

    expect(
      await screen.findByText("Unable to sign out. Please try again."),
    ).toBeTruthy();
    expect(pushMock).not.toHaveBeenCalled();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
