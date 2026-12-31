// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireUser, redirect } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/authz", () => ({
  requireUser,
}));

vi.mock("next/navigation", () => ({
  redirect,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("@/app/sign-out-button", () => ({
  SignOutButton: () => <button type="button">Sign out</button>,
}));

import PendingPage from "@/app/pending/page";

beforeEach(() => {
  requireUser.mockReset();
  redirect.mockReset();
});

describe("PendingPage", () => {
  it("shows the blocked message and email for a guest", async () => {
    requireUser.mockResolvedValue({
      id: "u1",
      email: "guest@example.com",
      name: "Guest",
      image: null,
      role: "guest",
    });

    render(await PendingPage());

    expect(screen.getByText("guest@example.com")).toBeTruthy();
    expect(
      screen.getByText(
        "Your account is waiting for access. Contact the admin to be added as a member.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("redirects members back to the gallery", async () => {
    requireUser.mockResolvedValue({
      id: "u2",
      email: "member@example.com",
      name: "Member",
      image: null,
      role: "member",
    });

    await PendingPage();

    expect(redirect).toHaveBeenCalledWith("/");
  });
});
