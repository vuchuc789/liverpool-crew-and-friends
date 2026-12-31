// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { signInSocial } = vi.hoisted(() => ({
  signInSocial: vi.fn(),
}));

vi.mock("@/lib/auth-client", () => ({
  authClient: {
    signIn: {
      social: signInSocial,
    },
  },
}));

import { LoginButtons } from "@/app/login/login-buttons";

beforeEach(() => {
  signInSocial.mockReset();
  signInSocial.mockResolvedValue({});
});

describe("LoginButtons", () => {
  it("starts Google sign-in with a root callback URL", async () => {
    const user = userEvent.setup();
    render(<LoginButtons />);

    await user.click(
      screen.getByRole("button", { name: "Continue with Google" }),
    );

    expect(signInSocial).toHaveBeenCalledWith({
      provider: "google",
      callbackURL: "/",
    });
  });

  it("hides Facebook by default when it is not configured", () => {
    render(<LoginButtons />);

    expect(
      screen.getByRole("button", { name: "Continue with Google" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Continue with Facebook" }),
    ).toBeNull();
  });

  it("starts Facebook sign-in when enabled", async () => {
    const user = userEvent.setup();
    render(<LoginButtons facebookEnabled />);

    await user.click(
      screen.getByRole("button", { name: "Continue with Facebook" }),
    );

    expect(signInSocial).toHaveBeenCalledWith({
      provider: "facebook",
      callbackURL: "/",
    });
  });

  it("shows a configuration message when no providers are enabled", () => {
    render(<LoginButtons googleEnabled={false} />);

    expect(screen.getByText("Sign-in is not configured yet.")).toBeTruthy();
  });

  it("shows an error message when sign-in is rejected", async () => {
    signInSocial.mockRejectedValue(new Error("provider unavailable"));
    const user = userEvent.setup();
    render(<LoginButtons />);

    await user.click(
      screen.getByRole("button", { name: "Continue with Google" }),
    );

    expect(
      await screen.findByText("Unable to sign in. Please try again."),
    ).toBeTruthy();
  });
});
