// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refreshMock, fetchMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock }),
}));

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

import { ProfileClient } from "@/app/profile/profile-client";

beforeEach(() => {
  refreshMock.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

describe("ProfileClient", () => {
  it("saves the nickname and refreshes the header", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ nickname: "Nick" }));
    const user = userEvent.setup();
    render(<ProfileClient initialNickname="" />);

    await user.type(screen.getByLabelText("Nickname"), "Nick");
    await user.click(screen.getByRole("button", { name: "Save nickname" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/profile",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ nickname: "Nick" }),
        }),
      );
    });
    expect(await screen.findByText("Nickname saved.")).toBeTruthy();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("shows an error when saving fails", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ error: "Unable to save nickname" }, 400),
    );
    const user = userEvent.setup();
    render(<ProfileClient initialNickname="Old" />);

    await user.clear(screen.getByLabelText("Nickname"));
    await user.type(screen.getByLabelText("Nickname"), "New");
    await user.click(screen.getByRole("button", { name: "Save nickname" }));

    expect(
      await screen.findByText("Unable to save nickname"),
    ).toBeTruthy();
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
