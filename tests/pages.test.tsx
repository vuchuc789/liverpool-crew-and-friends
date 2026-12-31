// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/roles";

const {
  connectionMock,
  redirectMock,
  getSessionMock,
  listMediaMock,
} = vi.hoisted(() => ({
  connectionMock: vi.fn(),
  redirectMock: vi.fn(),
  getSessionMock: vi.fn(),
  listMediaMock: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: connectionMock,
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));

vi.mock("@/lib/auth-server", () => ({
  getAuth: () => ({ api: { getSession: getSessionMock } }),
}));

vi.mock("@/lib/media-store", () => ({
  listMedia: listMediaMock,
}));

vi.mock("@/app/app-header", () => ({
  AppHeader: ({ user }: { user: { email: string } }) => (
    <header data-testid="app-header">{user.email}</header>
  ),
}));

vi.mock("@/app/gallery", () => ({
  Gallery: ({ items }: { items: unknown[] }) => (
    <div data-testid="gallery">{items.length}</div>
  ),
}));

vi.mock("@/app/manage/manage-client", () => ({
  ManageClient: ({ role, userId }: { role: string; userId: string }) => (
    <div
      data-testid="manage-client"
      data-role={role}
      data-user-id={userId}
    />
  ),
}));

vi.mock("@/app/admin/users/users-client", () => ({
  UsersClient: () => <div data-testid="users-client" />,
}));

import AdminUsersPage from "@/app/admin/users/page";
import ManagePage from "@/app/manage/page";
import { GalleryContent } from "@/app/page";

function setSession(role: Role | null) {
  if (role === null) {
    getSessionMock.mockResolvedValue(null);
    return;
  }
  getSessionMock.mockResolvedValue({
    user: {
      id: `${role}-1`,
      email: `${role}@example.com`,
      name: role,
      image: null,
      role,
    },
  });
}

beforeEach(() => {
  connectionMock.mockReset();
  connectionMock.mockResolvedValue(undefined);
  redirectMock.mockReset();
  redirectMock.mockImplementation((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  });
  getSessionMock.mockReset();
  listMediaMock.mockReset();
  listMediaMock.mockResolvedValue([]);
});

describe("home page guard", () => {
  it("redirects signed-out visitors to /login before loading media", async () => {
    setSession(null);

    await expect(GalleryContent()).rejects.toThrow("REDIRECT:/login");
    expect(listMediaMock).not.toHaveBeenCalled();
  });

  it("redirects guests to /pending before loading media", async () => {
    setSession("guest");

    await expect(GalleryContent()).rejects.toThrow("REDIRECT:/pending");
    expect(listMediaMock).not.toHaveBeenCalled();
  });

  it("renders the gallery for members", async () => {
    setSession("member");

    render(await GalleryContent());

    expect(screen.getByTestId("app-header").textContent).toContain(
      "member@example.com",
    );
    expect(screen.getByTestId("gallery")).toBeTruthy();
    expect(listMediaMock).toHaveBeenCalledTimes(1);
  });

  it("renders the gallery for admins", async () => {
    setSession("admin");

    render(await GalleryContent());

    expect(screen.getByTestId("app-header").textContent).toContain(
      "admin@example.com",
    );
    expect(screen.getByTestId("gallery")).toBeTruthy();
    expect(listMediaMock).toHaveBeenCalledTimes(1);
  });
});

describe("manage page guard", () => {
  it("redirects signed-out visitors to /login", async () => {
    setSession(null);

    await expect(ManagePage()).rejects.toThrow("REDIRECT:/login");
    expect(screen.queryByTestId("manage-client")).toBeNull();
  });

  it("redirects guests to /pending", async () => {
    setSession("guest");

    await expect(ManagePage()).rejects.toThrow("REDIRECT:/pending");
    expect(screen.queryByTestId("manage-client")).toBeNull();
  });

  it("passes the member role and user id to the manage client", async () => {
    setSession("member");

    render(await ManagePage());

    const client = screen.getByTestId("manage-client");
    expect(client.getAttribute("data-role")).toBe("member");
    expect(client.getAttribute("data-user-id")).toBe("member-1");
  });

  it("passes the admin role and user id to the manage client", async () => {
    setSession("admin");

    render(await ManagePage());

    const client = screen.getByTestId("manage-client");
    expect(client.getAttribute("data-role")).toBe("admin");
    expect(client.getAttribute("data-user-id")).toBe("admin-1");
  });
});

describe("admin users page guard", () => {
  it("redirects signed-out visitors to /login", async () => {
    setSession(null);

    await expect(AdminUsersPage()).rejects.toThrow("REDIRECT:/login");
    expect(screen.queryByTestId("users-client")).toBeNull();
  });

  it("redirects guests to /pending", async () => {
    setSession("guest");

    await expect(AdminUsersPage()).rejects.toThrow("REDIRECT:/pending");
    expect(screen.queryByTestId("users-client")).toBeNull();
  });

  it("redirects members to the gallery", async () => {
    setSession("member");

    await expect(AdminUsersPage()).rejects.toThrow("REDIRECT:/");
    expect(screen.queryByTestId("users-client")).toBeNull();
  });

  it("renders the users client for admins", async () => {
    setSession("admin");

    render(await AdminUsersPage());

    expect(screen.getByTestId("users-client")).toBeTruthy();
  });
});
