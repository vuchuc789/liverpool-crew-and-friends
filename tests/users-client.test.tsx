// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { UserSummary } from "@/lib/user-store";
import { UsersClient } from "@/app/admin/users/users-client";

function makeUser(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: "u1",
    name: "Friend",
    email: "friend@example.com",
    role: "guest",
    createdAt: "2026-01-01T00:00:00.000Z",
    protected: false,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

type FetchHandler = (
  method: string,
  url: string,
  body: unknown,
) => Response | Promise<Response>;

function stubFetch(handler: FetchHandler) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown;
    if (typeof init?.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    return handler(method, url, body);
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("UsersClient", () => {
  it("fetches users and renders name, email, and role", async () => {
    const fetchMock = stubFetch((method, url) => {
      if (method === "GET" && url === "/api/admin/users") {
        return jsonResponse({
          users: [
            makeUser({ role: "member" }),
            makeUser({
              id: "u2",
              name: "Other",
              email: "other@example.com",
              role: "admin",
            }),
          ],
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<UsersClient />);

    expect(await screen.findByText("Friend")).toBeTruthy();
    expect(screen.getByText("friend@example.com")).toBeTruthy();
    expect(screen.getByText("Other")).toBeTruthy();
    expect(screen.getByText("other@example.com")).toBeTruthy();
    expect(
      (
        screen.getByLabelText(
          "Role for friend@example.com",
        ) as HTMLSelectElement
      ).value,
    ).toBe("member");
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/admin/users" &&
          (init?.method ?? "GET").toUpperCase() === "GET",
      ),
    ).toBe(true);
  });

  it("locks the protected admin row", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/admin/users") {
        return jsonResponse({
          users: [
            makeUser({
              id: "admin-1",
              name: "Boss",
              email: "admin@example.com",
              role: "admin",
              protected: true,
            }),
          ],
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<UsersClient />);

    expect(await screen.findByText("Protected admin")).toBeTruthy();
    const select = screen.getByLabelText(
      "Role for admin@example.com",
    ) as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    const save = screen.getByRole("button", {
      name: "Save role for admin@example.com",
    }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
  });

  it("saves a role change and updates the displayed role", async () => {
    const user = userEvent.setup();
    const fetchMock = stubFetch((method, url, body) => {
      if (method === "GET" && url === "/api/admin/users") {
        return jsonResponse({ users: [makeUser({ role: "guest" })] });
      }
      if (method === "PATCH" && url === "/api/admin/users/u1") {
        const role = (body as { role: string }).role;
        return jsonResponse({
          user: makeUser({ role: role as UserSummary["role"] }),
        });
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<UsersClient />);

    const select = (await screen.findByLabelText(
      "Role for friend@example.com",
    )) as HTMLSelectElement;
    await user.selectOptions(select, "admin");
    await user.click(
      screen.getByRole("button", { name: "Save role for friend@example.com" }),
    );

    await waitFor(() => {
      expect(
        (
          screen.getByLabelText(
            "Role for friend@example.com",
          ) as HTMLSelectElement
        ).value,
      ).toBe("admin");
    });
    expect(
      fetchMock.mock.calls.some(
        ([input, init]) =>
          String(input) === "/api/admin/users/u1" &&
          (init?.method ?? "GET").toUpperCase() === "PATCH" &&
          JSON.parse(String(init?.body))?.role === "admin",
      ),
    ).toBe(true);
  });

  it("shows an alert without the empty state when loading fails", async () => {
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/admin/users") {
        return jsonResponse({ error: "Failed to load users" }, 500);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<UsersClient />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Failed to load users");
    expect(screen.queryByText("No users yet.")).toBeNull();
  });

  it("shows an alert with the server error when saving fails", async () => {
    const user = userEvent.setup();
    stubFetch((method, url) => {
      if (method === "GET" && url === "/api/admin/users") {
        return jsonResponse({ users: [makeUser({ role: "guest" })] });
      }
      if (method === "PATCH" && url === "/api/admin/users/u1") {
        return jsonResponse({ error: "Cannot change role" }, 403);
      }
      return jsonResponse({ error: "not found" }, 404);
    });

    render(<UsersClient />);

    const select = (await screen.findByLabelText(
      "Role for friend@example.com",
    )) as HTMLSelectElement;
    await user.selectOptions(select, "member");
    await user.click(
      screen.getByRole("button", { name: "Save role for friend@example.com" }),
    );

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Cannot change role");
  });
});
