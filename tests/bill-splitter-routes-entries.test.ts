import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/authz";
import {
  BillSplitterError,
  type BillSplitSnapshot,
} from "@/lib/bill-splitter/types";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  getRequestUser: vi.fn(),
  addParticipant: vi.fn(),
  removeParticipant: vi.fn(),
  createEntry: vi.fn(),
  updateEntry: vi.fn(),
  deleteEntry: vi.fn(),
}));

vi.mock("next/server", () => ({
  connection: mocks.connection,
}));

vi.mock("@/lib/authz", () => ({
  getRequestUser: mocks.getRequestUser,
}));

vi.mock("@/lib/bill-splitter/store", () => ({
  addParticipant: mocks.addParticipant,
  removeParticipant: mocks.removeParticipant,
  createEntry: mocks.createEntry,
  updateEntry: mocks.updateEntry,
  deleteEntry: mocks.deleteEntry,
}));

const participantsRoute = await import(
  "@/app/api/bill-splitter/groups/[id]/participants/route"
);
const participantRoute = await import(
  "@/app/api/bill-splitter/groups/[id]/participants/[userId]/route"
);
const entriesRoute = await import(
  "@/app/api/bill-splitter/groups/[id]/entries/route"
);
const entryRoute = await import(
  "@/app/api/bill-splitter/groups/[id]/entries/[entryId]/route"
);

const { POST: addParticipantRoute } = participantsRoute;
const { DELETE: removeParticipantRoute } = participantRoute;
const { POST: createEntryRoute } = entriesRoute;
const {
  PATCH: updateEntryRoute,
  DELETE: deleteEntryRoute,
} = entryRoute;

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
const ENTRY_UUID = "00000000-0000-0000-0000-000000000002";

function groupParams(id = GROUP_UUID) {
  return { params: Promise.resolve({ id }) };
}

function participantParams(userId = "u2", id = GROUP_UUID) {
  return { params: Promise.resolve({ id, userId }) };
}

function entryParams(
  entryId = ENTRY_UUID,
  id = GROUP_UUID,
) {
  return { params: Promise.resolve({ id, entryId }) };
}

function makeSnapshot(): BillSplitSnapshot {
  return {
    group: {
      id: GROUP_UUID,
      name: "Dinner",
      ownerId: "u1",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
      participants: [
        { id: "u1", name: "Alice", nickname: null },
        { id: "u2", name: "Bob", nickname: null },
      ],
    },
    entries: [],
    balances: [
      { userId: "u1", balancePence: 0 },
      { userId: "u2", balancePence: 0 },
    ],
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

const validEntryBody = {
  paidById: "u1",
  involvedUserIds: ["u1", "u2"],
  amountPence: 1000,
  note: "Dinner",
};

let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.connection.mockResolvedValue(undefined);
});

afterEach(() => {
  consoleErrorSpy.mockRestore();
});

describe("participant routes", () => {
  it("adds and removes participants with owner/admin rules enforced by store", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);
    const snapshot = makeSnapshot();

    mocks.addParticipant.mockResolvedValue(snapshot);
    const added = await addParticipantRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants`,
        "POST",
        { userId: "u2" },
      ),
      groupParams(),
    );
    expect(added.status).toBe(200);
    expect(await added.json()).toEqual({ snapshot });
    expect(mocks.addParticipant).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      "u2",
    );

    mocks.removeParticipant.mockResolvedValue(snapshot);
    const removed = await removeParticipantRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants/u2`,
        { method: "DELETE" },
      ),
      participantParams("u2"),
    );
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ snapshot });
    expect(mocks.removeParticipant).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      "u2",
    );

    mocks.addParticipant.mockRejectedValue(
      new BillSplitterError("FORBIDDEN", "Only the owner can manage"),
    );
    const forbidden = await addParticipantRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants`,
        "POST",
        { userId: "u3" },
      ),
      groupParams(),
    );
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: "Only the owner can manage",
    });

    mocks.addParticipant.mockClear();
    const malformed = await addParticipantRoute(
      jsonRequest(
        "/api/bill-splitter/groups/not-a-uuid/participants",
        "POST",
        { userId: "u2" },
      ),
      groupParams("not-a-uuid"),
    );
    expect(malformed.status).toBe(404);
    expect(await malformed.json()).toEqual({ error: "Split not found" });
    expect(mocks.addParticipant).not.toHaveBeenCalled();

    mocks.removeParticipant.mockClear();
    const malformedRemove = await removeParticipantRoute(
      request("/api/bill-splitter/groups/not-a-uuid/participants/u2", {
        method: "DELETE",
      }),
      participantParams("u2", "not-a-uuid"),
    );
    expect(malformedRemove.status).toBe(404);
    expect(await malformedRemove.json()).toEqual({ error: "Split not found" });
    expect(mocks.removeParticipant).not.toHaveBeenCalled();
  });
});

describe("entry collection route", () => {
  it("creates entries with 201 and maps validation/conflict errors", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);
    const snapshot = makeSnapshot();

    mocks.createEntry.mockResolvedValue(snapshot);
    const created = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ snapshot });
    expect(mocks.createEntry).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      validEntryBody,
    );

    mocks.createEntry.mockRejectedValue(
      new BillSplitterError("BAD_REQUEST", "Amount is invalid"),
    );
    const badRequest = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(badRequest.status).toBe(400);
    expect(await badRequest.json()).toEqual({
      error: "Amount is invalid",
    });

    mocks.createEntry.mockRejectedValue(
      new BillSplitterError("CONFLICT", "Already exists"),
    );
    const conflict = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ error: "Already exists" });

    mocks.createEntry.mockClear();
    const malformedJson = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        "{",
      ),
      groupParams(),
    );
    expect(malformedJson.status).toBe(400);
    expect(mocks.createEntry).not.toHaveBeenCalled();

    const badSplitId = await createEntryRoute(
      jsonRequest(
        "/api/bill-splitter/groups/not-a-uuid/entries",
        "POST",
        validEntryBody,
      ),
      groupParams("not-a-uuid"),
    );
    expect(badSplitId.status).toBe(404);
    expect(await badSplitId.json()).toEqual({ error: "Split not found" });
    expect(mocks.createEntry).not.toHaveBeenCalled();
  });
});

describe("entry item route", () => {
  it("updates and deletes entries with UUID validation", async () => {
    const sessionUser = user("member");
    mocks.getRequestUser.mockResolvedValue(sessionUser);
    const snapshot = makeSnapshot();

    mocks.updateEntry.mockResolvedValue(snapshot);
    const patched = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        "PATCH",
        validEntryBody,
      ),
      entryParams(),
    );
    expect(patched.status).toBe(200);
    expect(await patched.json()).toEqual({ snapshot });
    expect(mocks.updateEntry).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      ENTRY_UUID,
      validEntryBody,
    );

    mocks.updateEntry.mockClear();
    const malformedEntryId = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/not-a-uuid`,
        "PATCH",
        validEntryBody,
      ),
      entryParams("not-a-uuid"),
    );
    expect(malformedEntryId.status).toBe(404);
    expect(await malformedEntryId.json()).toEqual({
      error: "Addition not found",
    });
    expect(mocks.updateEntry).not.toHaveBeenCalled();

    mocks.updateEntry.mockClear();
    const malformedSplitId = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/not-a-uuid/entries/${ENTRY_UUID}`,
        "PATCH",
        validEntryBody,
      ),
      entryParams(ENTRY_UUID, "not-a-uuid"),
    );
    expect(malformedSplitId.status).toBe(404);
    expect(await malformedSplitId.json()).toEqual({
      error: "Split not found",
    });
    expect(mocks.updateEntry).not.toHaveBeenCalled();

    mocks.updateEntry.mockClear();
    const malformedBody = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        "PATCH",
        "{",
      ),
      entryParams(),
    );
    expect(malformedBody.status).toBe(400);
    expect(mocks.updateEntry).not.toHaveBeenCalled();

    mocks.deleteEntry.mockResolvedValue(snapshot);
    const deleted = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        { method: "DELETE" },
      ),
      entryParams(),
    );
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ snapshot });
    expect(mocks.deleteEntry).toHaveBeenCalledWith(
      sessionUser,
      GROUP_UUID,
      ENTRY_UUID,
    );

    mocks.deleteEntry.mockRejectedValue(
      new BillSplitterError("NOT_FOUND", "Entry not found"),
    );
    const notFound = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        { method: "DELETE" },
      ),
      entryParams(),
    );
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({ error: "Entry not found" });

    mocks.deleteEntry.mockClear();
    const malformedDeleteId = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/not-a-uuid`,
        { method: "DELETE" },
      ),
      entryParams("not-a-uuid"),
    );
    expect(malformedDeleteId.status).toBe(404);
    expect(await malformedDeleteId.json()).toEqual({
      error: "Addition not found",
    });
    expect(mocks.deleteEntry).not.toHaveBeenCalled();
  });

  it("returns guest 403 and signed out 401 without calling store", async () => {
    mocks.getRequestUser.mockResolvedValue(null);
    const unauthParticipants = await addParticipantRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants`,
        "POST",
        { userId: "u2" },
      ),
      groupParams(),
    );
    expect(unauthParticipants.status).toBe(401);

    const unauthCreateEntry = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(unauthCreateEntry.status).toBe(401);

    const unauthPatch = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        "PATCH",
        validEntryBody,
      ),
      entryParams(),
    );
    expect(unauthPatch.status).toBe(401);

    const unauthDelete = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        { method: "DELETE" },
      ),
      entryParams(),
    );
    expect(unauthDelete.status).toBe(401);

    mocks.getRequestUser.mockResolvedValue(user("guest"));
    const guestParticipants = await addParticipantRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants`,
        "POST",
        { userId: "u2" },
      ),
      groupParams(),
    );
    expect(guestParticipants.status).toBe(403);

    const guestRemoveParticipant = await removeParticipantRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/participants/u2`,
        { method: "DELETE" },
      ),
      participantParams("u2"),
    );
    expect(guestRemoveParticipant.status).toBe(403);

    const guestCreateEntry = await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(guestCreateEntry.status).toBe(403);

    const guestPatch = await updateEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        "PATCH",
        validEntryBody,
      ),
      entryParams(),
    );
    expect(guestPatch.status).toBe(403);

    const guestDelete = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        { method: "DELETE" },
      ),
      entryParams(),
    );
    expect(guestDelete.status).toBe(403);

    expect(mocks.addParticipant).not.toHaveBeenCalled();
    expect(mocks.removeParticipant).not.toHaveBeenCalled();
    expect(mocks.createEntry).not.toHaveBeenCalled();
    expect(mocks.updateEntry).not.toHaveBeenCalled();
    expect(mocks.deleteEntry).not.toHaveBeenCalled();
  });

  it("runs connection before authentication and maps unexpected errors to 500", async () => {
    const order: string[] = [];
    mocks.connection.mockImplementation(async () => {
      order.push("connection");
    });
    mocks.getRequestUser.mockImplementation(async () => {
      order.push("auth");
      return null;
    });
    await createEntryRoute(
      jsonRequest(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries`,
        "POST",
        validEntryBody,
      ),
      groupParams(),
    );
    expect(order).toEqual(["connection", "auth"]);

    mocks.getRequestUser.mockResolvedValue(user("member"));
    mocks.deleteEntry.mockRejectedValue(new Error("secret failure"));
    const unexpected = await deleteEntryRoute(
      request(
        `/api/bill-splitter/groups/${GROUP_UUID}/entries/${ENTRY_UUID}`,
        { method: "DELETE" },
      ),
      entryParams(),
    );
    expect(unexpected.status).toBe(500);
    expect(await unexpected.json()).toEqual({
      error: "Internal server error",
    });
  });
});
