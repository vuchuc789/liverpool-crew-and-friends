// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signOut, push, refresh } = vi.hoisted(() => ({
  signOut: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: { signOut },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

import { SignOutButton } from "@/app/sign-out-button";

beforeEach(() => {
  signOut.mockReset();
  signOut.mockResolvedValue({});
  push.mockReset();
  refresh.mockReset();
});

describe("SignOutButton", () => {
  it("signs out, navigates to login, and refreshes", async () => {
    const user = userEvent.setup();
    render(<SignOutButton />);

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/login");
    });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stays on the page and shows an alert when sign-out rejects", async () => {
    const user = userEvent.setup();
    signOut.mockRejectedValue(new Error("Network down"));
    render(<SignOutButton />);

    const button = screen.getByRole("button", {
      name: "Sign out",
    }) as HTMLButtonElement;
    await user.click(button);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Network down");
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });
  });

  it("stays on the page and shows an alert when sign-out returns an error", async () => {
    const user = userEvent.setup();
    signOut.mockResolvedValue({ error: { message: "Session expired" } });
    render(<SignOutButton />);

    const button = screen.getByRole("button", {
      name: "Sign out",
    }) as HTMLButtonElement;
    await user.click(button);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Session expired");
    expect(push).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(button.disabled).toBe(false);
    });
  });
});
