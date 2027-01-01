import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";
import {
  BillSplitterError,
  type BillSplitMember,
  type BillSplitSnapshot,
  type BillSplitSummary,
} from "@/lib/bill-splitter/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  getRequestUser: vi.fn(),
  listMembers: vi.fn(),
  listGroupsForUser: vi.fn(),
  createGroup: vi.fn(),
  getSnapshotForUser: vi.fn(),
  renameGroup: vi.fn(),
  deleteGroup: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: mocks.getRequestUser,
}));

vi.mock("@/lib/bill-splitter/store", () => ({
  listMembers: mocks.listMembers,
  listGroupsForUser: mocks.listGroupsForUser,
  createGroup: mocks.createGroup,
  getSnapshotForUser: mocks.getSnapshotForUser,
  renameGroup: mocks.renameGroup,
  deleteGroup: mocks.deleteGroup,
}));

const membersRoute = await import("@/app/api/bill-splitter/members/route");
const groupsRoute = await import("@/app/api/bill-splitter/groups/route");
const groupRoute = await import("@/app/api/bill-splitter/groups/[id]/route");

const { GET: getMembersRoute } = membersRoute;
const { GET: listGroupsRoute, POST: createGroupRoute } = groupsRoute;
const {
  GET: getGroupRoute,
  PATCH: patchGroupRoute,
  DELETE: deleteGroupRoute,
} = groupRoute;

function user(role: SessionUser["role"], id = "u1"): SessionUser {
  return {
    id,
    email: `${id}@example.com`,
    name: id,
    nickname: null,
    image: null,
    role,
  };
}

function request(path: string, init: RequestInit = {}): Request {
  return new Request(`http://localhost${path}`, init);
}

function jsonRequest(
  path: string,
  method: string,
  body?: unknown,
): Request {
  if (body === undefined) {
    return request(path, { method });
  }
  return request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

const GROUP_UUID = "00000000-0000-0000-0000-000000000001";

function groupParams(id = GROUP_UUID) {
  return { params: Promise.resolve({ id }) };
}

function makeMember(overrides: Partial<BillSplitMember> = {}): BillSplitMember {
  return { id: "u1", name: "Alice", nickname: null, ...overrides };
}

function makeSummary(overrides: Partial<BillSplitSummary> = {}): BillSplitSummary {
  return {
    id: GROUP_UUID,
    name: "Dinner",
    ownerId: "u1",
    participantCount: 1,
    entryCount: 0,
    isParticipant: true,
    isOwner: true,
    ...overrides,
  };
}

function makeSnapshot(): BillSplitSnapshot {
  return {
    group: {
      id: GROUP_UUID,
      name: "Dinner",
      ownerId: "u1",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
      participants: [{ id: "u1", name: "Alice", nickname: null }],
    },
    entries: [],
    balances: [{ userId: "u1", balancePence: 0 }],
    settlements: [],
    viewer: {
      id: "u1",
      role: "member",
      isParticipant: true,
      canManageGroup: true,
      canAddEntry: true,
      canManageParticipants: true,
    },
  };
}

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.connection.mockResolvedValue(undefined);
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe("GET /api/bill-splitter/groups auth guard", () => {
  it("returns 401 without a session and 403 for guests without calling store", async () => {
    mocks.getRequestUser.mockResolvedValue(null);
    const unauth = await listGroupsRoute(
      request("/api/bill-splitter/groups"),
    );
    expect(unauth.status).toBe(401);
    expect(mocks.connection).toHaveBeenCalledTimes(1);
    expect(mocks.listGroupsForUser).not.toHaveBeenCalled();

    mocks.getRequestUser.mockResolvedValue(user("guest"));
    const guest = await listGroupsRoute(request("/api/bill-splitter/groups"));
    expect(guest.status).toBe(403);
    expect(mocks.listGroupsForUser).not.toHaveBeenCalled();
  });

  it("runs connection before authentication", async () => {
    const order: string[] = [];
    mocks.connection.mockImplementation(async () => {
      order.push("connection");
    });
    mocks.getRequestUser.mockImplementation(async () => {
      order.push("auth");
      return null;
    });

    await listGroupsRoute(request("/api/bill-splitter/groups"));

    expect(order).toEqual(["connection", "auth"]);
  });
});

describe("GET /api/bill-splitter/groups and members", () => {
  it("lists groups for members and includes members list without emails", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);
    const groups = [makeSummary()];
    mocks.listGroupsForUser.mockResolvedValue(groups);

    const groupsResponse = await listGroupsRoute(
      request("/api/bill-splitter/groups"),
    );
    expect(groupsResponse.status).toBe(200);
    expect(await groupsResponse.json()).toEqual({ groups });
    expect(mocks.listGroupsForUser).toHaveBeenCalledWith(sessionUser);

    const members = [makeMember(), makeMember({ id: "u2", name: "Bob" })];
    mocks.listMembers.mockResolvedValue(members);
    const membersResponse = await getMembersRoute(
      request("/api/bill-splitter/members"),
    );
    expect(membersResponse.status).toBe(200);
    const membersBody = await membersResponse.json();
    expect(membersBody).toEqual({ members });
    expect(JSON.stringify(membersBody)).not.toContain("@");
    expect(mocks.connection).toHaveBeenCalledTimes(2);
  });

  it("allows admins and maps unexpected errors to 500", async () => {
    const admin = user("admin");
    mocks.getRequestUser.mockResolvedValue(admin);
    mocks.listGroupsForUser.mockRejectedValue(new Error("secret failure"));

    const response = await listGroupsRoute(
      request("/api/bill-splitter/groups"),
    );
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Internal server error" });
    expect(consoleErrorSpy).toHaveBeenCalled();

    mocks.listMembers.mockRejectedValue(new Error("secret failure"));
    const membersResponse = await getMembersRoute(
      request("/api/bill-splitter/members"),
    );
    expect(membersResponse.status).toBe(500);
    expect(await membersResponse.json()).toEqual({
      error: "Internal server error",
    });
  });
});

describe("POST /api/bill-splitter/groups", () => {
  it("creates a group from a JSON body with 201 and maps store errors", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);
    const group = makeSummary();
    mocks.createGroup.mockResolvedValue(group);

    const created = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", { name: "Dinner" }),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ group });
    expect(mocks.createGroup).toHaveBeenCalledWith(sessionUser, "Dinner");

    mocks.createGroup.mockClear();
    const malformed = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", "{"),
    );
    expect(malformed.status).toBe(400);
    expect(mocks.createGroup).not.toHaveBeenCalled();

    const nonObject = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", "[]"),
    );
    expect(nonObject.status).toBe(400);
    expect(mocks.createGroup).not.toHaveBeenCalled();

    mocks.createGroup.mockRejectedValue(
      new BillSplitterError("BAD_REQUEST", "Name is required"),
    );
    const badRequest = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", { name: "" }),
    );
    expect(badRequest.status).toBe(400);
    expect(await badRequest.json()).toEqual({ error: "Name is required" });

    mocks.createGroup.mockRejectedValue(
      new BillSplitterError("CONFLICT", "Group already exists"),
    );
    const conflict = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", { name: "Dinner" }),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: "Group already exists" });

    mocks.createGroup.mockRejectedValue(new Error("secret failure"));
    const unexpected = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", { name: "Dinner" }),
    );
    expect(unexpected.status).toBe(500);
    expect(await unexpected.json()).toEqual({
      error: "Internal server error",
    });
  });

  it("returns 401 and 403 before parsing the body", async () => {
    mocks.getRequestUser.mockResolvedValue(null);
    const unauth = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", "{"),
    );
    expect(unauth.status).toBe(401);
    expect(mocks.createGroup).not.toHaveBeenCalled();

    mocks.getRequestUser.mockResolvedValue(user("guest"));
    const guest = await createGroupRoute(
      jsonRequest("/api/bill-splitter/groups", "POST", { name: "Dinner" }),
    );
    expect(guest.status).toBe(403);
    expect(mocks.createGroup).not.toHaveBeenCalled();
  });
});

describe("GET/PATCH/DELETE /api/bill-splitter/groups/[id]", () => {
  it("validates split UUIDs and returns snapshot or 404 on GET/PATCH/DELETE group", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);

    const malformedGet = await getGroupRoute(
      request("/api/bill-splitter/groups/not-a-uuid"),
      groupParams("not-a-uuid"),
    );
    expect(malformedGet.status).toBe(404);
    expect(await malformedGet.json()).toEqual({ error: "Split not found" });
    expect(mocks.getSnapshotForUser).not.toHaveBeenCalled();

    mocks.getSnapshotForUser.mockResolvedValue(null);
    const missing = await getGroupRoute(
      request(`/api/bill-splitter/groups/${GROUP_UUID}`),
      groupParams(),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "Split not found" });

    const snapshot = makeSnapshot();
    mocks.getSnapshotForUser.mockResolvedValue(snapshot);
    const found = await getGroupRoute(
      request(`/api/bill-splitter/groups/${GROUP_UUID}`),
      groupParams(),
    );
    expect(found.status).toBe(200);
    expect(await found.json()).toEqual({ snapshot });
    expect(mocks.getSnapshotForUser).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
    );

    mocks.renameGroup.mockResolvedValue(snapshot);
    const patched = await patchGroupRoute(
      jsonRequest(`/api/bill-splitter/groups/${GROUP_UUID}`, "PATCH", {
        name: "Trip",
      }),
      groupParams(),
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toEqual({ snapshot });
    expect(mocks.renameGroup).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      "Trip",
    );

    mocks.deleteGroup.mockResolvedValue(undefined);
    const deleted = await deleteGroupRoute(
      request(`/api/bill-splitter/groups/${GROUP_UUID}`, {
        method: "DELETE",
      }),
      groupParams(),
    );
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ ok: true });
    expect(mocks.deleteGroup).toHaveBeenCalledWith(sessionUser, GROUP_UUID);

    mocks.renameGroup.mockRejectedValue(
      new BillSplitterError("FORBIDDEN", "Only the owner can rename"),
    );
    const forbidden = await patchGroupRoute(
      jsonRequest(`/api/bill-splitter/groups/${GROUP_UUID}`, "PATCH", {
        name: "Trip",
      }),
      groupParams(),
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: "Only the owner can rename",
    });
  });

  it("returns 401/403 and rejects malformed bodies or ids before mutation", async () => {
    mocks.getRequestUser.mockResolvedValue(null);
    expect(
      (
        await getGroupRoute(
          request(`/api/bill-splitter/groups/${GROUP_UUID}`),
          groupParams(),
        )
      ).status,
    ).toBe(401);

    mocks.getRequestUser.mockResolvedValue(user("guest"));
    expect(
      (
        await patchGroupRoute(
          jsonRequest(`/api/bill-splitter/groups/${GROUP_UUID}`, "PATCH", {
            name: "Trip",
          }),
          groupParams(),
        )
      ).status,
    ).toBe(403);
    expect(mocks.renameGroup).not.toHaveBeenCalled();

    mocks.getRequestUser.mockResolvedValue(user("member"));
    const badIdPatch = await patchGroupRoute(
      jsonRequest("/api/bill-splitter/groups/bad-id", "PATCH", { name: "X" }),
      groupParams("bad-id"),
    );
    expect(badIdPatch.status).toBe(404);
    expect(await badIdPatch.json()).toEqual({ error: "Split not found" });
    expect(mocks.renameGroup).not.toHaveBeenCalled();

    const badIdDelete = await deleteGroupRoute(
      request("/api/bill-splitter/groups/bad-id", { method: "DELETE" }),
      groupParams("bad-id"),
    );
    expect(badIdDelete.status).toBe(404);
    expect(mocks.deleteGroup).not.toHaveBeenCalled();

    const malformedBody = await patchGroupRoute(
      jsonRequest(`/api/bill-splitter/groups/${GROUP_UUID}`, "PATCH", "{"),
      groupParams(),
    );
    expect(malformedBody.status).toBe(400);
    expect(mocks.renameGroup).not.toHaveBeenCalled();

    const nonObjectBody = await patchGroupRoute(
      jsonRequest(`/api/bill-splitter/groups/${GROUP_UUID}`, "PATCH", "null"),
      groupParams(),
    );
    expect(nonObjectBody.status).toBe(400);
    expect(mocks.renameGroup).not.toHaveBeenCalled();
  });

  it("maps store errors on DELETE and maps unexpected errors to 500", async () => {
    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.deleteGroup.mockRejectedValue(
      new BillSplitterError("FORBIDDEN", "Not allowed"),
    );
    const forbidden = await deleteGroupRoute(
      request(`/api/bill-splitter/groups/${GROUP_UUID}`, {
        method: "DELETE",
      }),
      groupParams(),
    );
    expect(forbidden.status).toBe(403);

    mocks.deleteGroup.mockRejectedValue(new Error("secret failure"));
    const unexpected = await deleteGroupRoute(
      request(`/api/bill-splitter/groups/${GROUP_UUID}`, {
        method: "DELETE",
      }),
      groupParams(),
    );
    expect(unexpected.status).toBe(500);
    expect(await unexpected.json()).toEqual({
      error: "Internal server error",
    });
  });
});
