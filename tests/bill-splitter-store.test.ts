import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const dbMocks = vi.hoisted(() => ({ getDb: vi.fn() }));

vi.mock("@/db", () => ({ getDb: dbMocks.getDb }));

const {
  billSplitEntries,
  billSplitEntryParticipants,
  billSplitParticipants,
  billSplits,
} = await import("@/db/schema");

const {
  addParticipant,
  createEntry,
  createGroup,
  deleteEntry,
  deleteGroup,
  getSnapshotForUser,
  listGroupsForUser,
  listMembers,
  removeParticipant,
  renameGroup,
  updateEntry,
} = await import("@/lib/bill-splitter/store");

const GROUP_ID = "11111111-1111-4111-8111-111111111111";
const NEW_GROUP_ID = "33333333-3333-4333-8333-333333333333";
const ENTRY_ID = "22222222-2222-4222-8222-222222222222";

const member = (id: string) => ({ id, role: "member" as const });
const admin = (id: string) => ({ id, role: "admin" as const });
const guest = (id: string) => ({ id, role: "guest" as const });

type MockState = {
  selectResults: unknown[];
  insertResults: unknown[];
  updateResults: unknown[];
  inserts: Array<{ table: unknown; values: unknown }>;
  updates: Array<{ table: unknown; values: unknown }>;
  deletes: Array<{ table: unknown }>;
  forCalls: unknown[][];
  transactionCalls: number;
};

function makeSelectChain(getResult: () => unknown, state?: MockState) {
  const chain: Record<string, unknown> = {};
  for (const method of [
    "from",
    "where",
    "limit",
    "orderBy",
    "innerJoin",
    "leftJoin",
    "groupBy",
  ]) {
    chain[method] = () => chain;
  }
  chain.for = (...args: unknown[]) => {
    state?.forCalls.push(args);
    return chain;
  };
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(getResult()).then(onFulfilled, onRejected);
  return chain;
}

function makeInsertChain(table: unknown, state: MockState) {
  let result: unknown;
  const chain: Record<string, unknown> = {};
  chain.values = (values: unknown) => {
    state.inserts.push({ table, values });
    return chain;
  };
  chain.returning = () => {
    result = state.insertResults.shift();
    return chain;
  };
  chain.onConflictDoNothing = () => chain;
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(onFulfilled, onRejected);
  return chain;
}

function makeUpdateChain(table: unknown, state: MockState) {
  let result: unknown;
  const chain: Record<string, unknown> = {};
  chain.set = (values: unknown) => {
    state.updates.push({ table, values });
    return chain;
  };
  chain.where = () => chain;
  chain.returning = () => {
    result = state.updateResults.shift();
    return chain;
  };
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(onFulfilled, onRejected);
  return chain;
}

function makeDeleteChain(table: unknown, state: MockState) {
  let result: unknown;
  const chain: Record<string, unknown> = {};
  chain.where = () => {
    state.deletes.push({ table });
    return chain;
  };
  chain.returning = () => {
    result = state.updateResults.shift();
    return chain;
  };
  chain.then = (
    onFulfilled?: (value: unknown) => unknown,
    onRejected?: (reason: unknown) => unknown,
  ) => Promise.resolve(result).then(onFulfilled, onRejected);
  return chain;
}

function makeDb(
  selectResults: unknown[] = [],
  options: { insertResults?: unknown[]; updateResults?: unknown[] } = {},
) {
  const state: MockState = {
    selectResults: [...selectResults],
    insertResults: [...(options.insertResults ?? [])],
    updateResults: [...(options.updateResults ?? [])],
    inserts: [],
    updates: [],
    deletes: [],
    forCalls: [],
    transactionCalls: 0,
  };
  type MockDb = {
    select: ReturnType<typeof vi.fn>;
    insert: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    transaction: ReturnType<typeof vi.fn>;
  };
  const db: MockDb = {
    select: vi.fn(() =>
      makeSelectChain(() => state.selectResults.shift() ?? [], state),
    ),
    insert: vi.fn((table: unknown) => makeInsertChain(table, state)),
    update: vi.fn((table: unknown) => makeUpdateChain(table, state)),
    delete: vi.fn((table: unknown) => makeDeleteChain(table, state)),
    transaction: vi.fn(),
  };
  db.transaction.mockImplementation(
    async (fn: (tx: MockDb) => Promise<unknown>) => {
      state.transactionCalls += 1;
      return fn(db);
    },
  );
  dbMocks.getDb.mockReturnValue(db);
  return { db, state };
}

function groupRow(overrides: Record<string, unknown> = {}) {
  return {
    id: GROUP_ID,
    name: "Trip",
    ownerId: "owner",
    createdAt: new Date("2027-01-01T10:00:00.000Z"),
    updatedAt: new Date("2027-01-01T11:00:00.000Z"),
    ...overrides,
  };
}

function participantDisplay(
  id: string,
  name: string,
  nickname: string | null = null,
) {
  return { id, name, nickname };
}

function entryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: ENTRY_ID,
    paidById: "payer",
    createdById: "adder",
    amountPence: 1000,
    note: "Dinner",
    createdAt: new Date("2027-01-02T10:00:00.000Z"),
    updatedAt: new Date("2027-01-02T11:00:00.000Z"),
    ...overrides,
  };
}

function accessSelects(
  group: ReturnType<typeof groupRow>,
  userIds: string[],
) {
  return [[group], userIds.map((userId) => ({ userId }))];
}

function snapshotSelects(
  group: ReturnType<typeof groupRow>,
  participants: unknown[],
  entries: unknown[] = [],
  entryParticipants: unknown[] = [],
) {
  return [[group], participants, entries, entryParticipants];
}

function entryValues(state: MockState, index: number) {
  return state.inserts[index].values as Record<string, unknown>;
}

beforeEach(() => {
  dbMocks.getDb.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  dbMocks.getDb.mockReset();
});

describe("bill splitter store", () => {
  it("returns null for malformed split ids without touching Postgres", async () => {
    await expect(getSnapshotForUser(member("u1"), "split-1")).resolves.toBeNull();
    await expect(
      renameGroup(member("u1"), "split-1", "New"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteGroup(member("u1"), "split-1")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      addParticipant(member("u1"), "split-1", "p1"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      removeParticipant(member("u1"), "split-1", "p1"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      createEntry(member("u1"), "split-1", {}),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      updateEntry(member("u1"), "split-1", ENTRY_ID, {}),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      deleteEntry(member("u1"), "split-1", ENTRY_ID),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      updateEntry(member("u1"), GROUP_ID, "entry-1", {}),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      deleteEntry(member("u1"), GROUP_ID, "entry-1"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(dbMocks.getDb).not.toHaveBeenCalled();
  });

  it("rejects guest viewers without touching Postgres", async () => {
    await expect(listGroupsForUser(guest("g1"))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(getSnapshotForUser(guest("g1"), GROUP_ID)).resolves.toBeNull();
    await expect(
      renameGroup(guest("g1"), GROUP_ID, "New"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(deleteGroup(guest("g1"), GROUP_ID)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      addParticipant(guest("g1"), GROUP_ID, "p1"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      removeParticipant(guest("g1"), GROUP_ID, "p1"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      createEntry(guest("g1"), GROUP_ID, {}),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      updateEntry(guest("g1"), GROUP_ID, ENTRY_ID, {}),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      deleteEntry(guest("g1"), GROUP_ID, ENTRY_ID),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(dbMocks.getDb).not.toHaveBeenCalled();
  });

  it("returns null for a member who is not a participant, but a full admin snapshot for admins", async () => {
    const group = groupRow({ ownerId: "owner" });
    const participants = [
      participantDisplay("owner", "Owner"),
      participantDisplay("p1", "P1"),
    ];
    const userIds = ["owner", "p1"];

    makeDb([[group], participants]);
    await expect(
      getSnapshotForUser(member("stranger"), GROUP_ID),
    ).resolves.toBeNull();

    const operations = [
      () => renameGroup(member("stranger"), GROUP_ID, "New"),
      () => deleteGroup(member("stranger"), GROUP_ID),
      () => addParticipant(member("stranger"), GROUP_ID, "p2"),
      () => removeParticipant(member("stranger"), GROUP_ID, "p1"),
      () =>
        createEntry(member("stranger"), GROUP_ID, {
          paidById: "p1",
          involvedUserIds: ["p1"],
          amountPence: 100,
          note: "Snacks",
        }),
      () =>
        updateEntry(member("stranger"), GROUP_ID, ENTRY_ID, {
          paidById: "p1",
          involvedUserIds: ["p1"],
          amountPence: 100,
          note: "Snacks",
        }),
      () => deleteEntry(member("stranger"), GROUP_ID, ENTRY_ID),
    ];

    for (const operation of operations) {
      const { state } = makeDb(accessSelects(group, userIds));
      await expect(operation()).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(state.inserts).toEqual([]);
      expect(state.updates).toEqual([]);
      expect(state.deletes).toEqual([]);
    }

    makeDb(snapshotSelects(group, participants));
    const snapshot = await getSnapshotForUser(admin("admin"), GROUP_ID);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.viewer).toEqual({
      id: "admin",
      role: "admin",
      isParticipant: false,
      canManageGroup: true,
      canAddEntry: true,
      canManageParticipants: true,
    });
  });

  it("keeps demoted participants in snapshot history while excluding guests from the add picker", async () => {
    const group = groupRow({ ownerId: "owner" });
    const participants = [
      participantDisplay("owner", "Owner"),
      participantDisplay("demoted", "Demoted"),
    ];
    makeDb(
      snapshotSelects(
        group,
        participants,
        [
          entryRow({
            paidById: "demoted",
            createdById: "owner",
            amountPence: 1000,
            note: "Old addition",
          }),
        ],
        [
          { entryId: ENTRY_ID, userId: "owner" },
          { entryId: ENTRY_ID, userId: "demoted" },
        ],
      ),
    );

    const snapshot = await getSnapshotForUser(member("owner"), GROUP_ID);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.group.participants).toEqual([
      participantDisplay("demoted", "Demoted"),
      participantDisplay("owner", "Owner"),
    ]);
    expect(snapshot!.balances).toEqual([
      { userId: "demoted", balancePence: 500 },
      { userId: "owner", balancePence: -500 },
    ]);
    expect(snapshot!.settlements).toEqual([
      { fromUserId: "owner", toUserId: "demoted", amountPence: 500 },
    ]);
    expect(snapshot!.viewer.canManageGroup).toBe(true);

    makeDb([
      [
        {
          id: "owner",
          name: "Owner",
          email: "owner@example.com",
          nickname: null,
          role: "member",
        },
        {
          id: "demoted",
          name: "Demoted",
          email: "demoted@example.com",
          nickname: null,
          role: "guest",
        },
        {
          id: "weird",
          name: "Weird",
          email: "weird@example.com",
          nickname: null,
          role: "superadmin",
        },
      ],
    ]);
    const members = await listMembers();
    expect(members.map((item) => item.id)).toEqual(["owner"]);
  });

  it("rejects blank group names and creates the group with the owner as participant", async () => {
    await expect(createGroup(member("u1"), "   ")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(dbMocks.getDb).not.toHaveBeenCalled();

    const created = groupRow({
      id: GROUP_ID,
      name: "Trip",
      ownerId: "u1",
    });
    const { state } = makeDb([], { insertResults: [[created]] });
    const summary = await createGroup(member("u1"), "  Trip  ");

    expect(summary).toEqual({
      id: GROUP_ID,
      name: "Trip",
      ownerId: "u1",
      participantCount: 1,
      entryCount: 0,
      isParticipant: true,
      isOwner: true,
    });
    expect(state.inserts).toHaveLength(2);
    expect(state.inserts[0].table).toBe(billSplits);
    expect(state.inserts[0].values).toEqual({
      name: "Trip",
      ownerId: "u1",
    });
    expect(state.inserts[1].table).toBe(billSplitParticipants);
    expect(state.inserts[1].values).toEqual({
      splitId: GROUP_ID,
      userId: "u1",
    });
  });

  it("runs multi-row mutations in transactions and locks the parent split row", async () => {
    const group = groupRow({ ownerId: "owner" });
    const created = groupRow({ id: GROUP_ID, name: "Trip", ownerId: "u1" });
    let setup = makeDb([], { insertResults: [[created]] });
    await createGroup(member("u1"), "Trip");
    expect(setup.state.transactionCalls).toBe(1);

    const participants = [
      participantDisplay("adder", "Adder"),
      participantDisplay("owner", "Owner"),
      participantDisplay("payer", "Payer"),
    ];
    const baseEntry = entryRow({
      paidById: "payer",
      createdById: "adder",
    });
    setup = makeDb([
      ...accessSelects(group, ["owner", "adder", "payer"]),
      [baseEntry],
      ...snapshotSelects(group, participants, [], []),
    ]);
    await updateEntry(member("adder"), GROUP_ID, ENTRY_ID, {
      paidById: "owner",
      involvedUserIds: ["owner"],
      amountPence: 1200,
      note: "Updated",
    });
    expect(setup.state.transactionCalls).toBe(1);
    expect(setup.state.forCalls).toContainEqual(["update"]);

    setup = makeDb(accessSelects(group, ["owner", "adder", "payer"]));
    await deleteGroup(member("owner"), GROUP_ID);
    expect(setup.state.transactionCalls).toBe(1);
    expect(setup.state.forCalls).toContainEqual(["update"]);
  });

  it("forbids non-owner members from renaming/deleting and allows owners/admins", async () => {
    const group = groupRow({ ownerId: "owner" });
    const participants = [
      participantDisplay("owner", "Owner"),
      participantDisplay("p1", "P1"),
    ];
    const userIds = ["owner", "p1"];

    let setup = makeDb(accessSelects(group, userIds));
    await expect(
      renameGroup(member("p1"), GROUP_ID, "New"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(setup.state.updates).toEqual([]);

    setup = makeDb(accessSelects(group, userIds));
    await expect(
      deleteGroup(member("p1"), GROUP_ID),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(setup.state.deletes).toEqual([]);

    const renamedGroup = groupRow({ ownerId: "owner", name: "New" });
    setup = makeDb([
      ...accessSelects(group, userIds),
      ...snapshotSelects(renamedGroup, participants),
    ]);
    const ownerSnapshot = await renameGroup(member("owner"), GROUP_ID, "  New  ");
    expect(ownerSnapshot.group.name).toBe("New");
    expect(setup.state.updates).toHaveLength(1);
    expect(setup.state.updates[0].table).toBe(billSplits);
    const renameValues = setup.state.updates[0].values as Record<string, unknown>;
    expect(renameValues.name).toBe("New");
    expect(renameValues.updatedAt).toBeInstanceOf(Date);

    setup = makeDb(accessSelects(group, userIds));
    await expect(deleteGroup(member("owner"), GROUP_ID)).resolves.toBeUndefined();
    expect(setup.state.deletes).toHaveLength(1);
    expect(setup.state.deletes[0].table).toBe(billSplits);

    setup = makeDb([
      ...accessSelects(group, userIds),
      ...snapshotSelects(renamedGroup, participants),
    ]);
    const adminSnapshot = await renameGroup(admin("admin"), GROUP_ID, "New");
    expect(adminSnapshot.group.name).toBe("New");
    expect(setup.state.updates).toHaveLength(1);

    setup = makeDb(accessSelects(group, userIds));
    await expect(deleteGroup(admin("admin"), GROUP_ID)).resolves.toBeUndefined();
    expect(setup.state.deletes).toHaveLength(1);
  });

  it("adds only existing member/admin users and rejects guests and duplicates", async () => {
    const group = groupRow({ ownerId: "owner" });
    const userIds = ["owner"];

    let setup = makeDb([
      ...accessSelects(group, userIds),
      [{ id: "g1", email: "g1@example.com", role: "guest" }],
    ]);
    await expect(
      addParticipant(member("owner"), GROUP_ID, "g1"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.inserts).toEqual([]);

    setup = makeDb([...accessSelects(group, userIds), []]);
    await expect(
      addParticipant(member("owner"), GROUP_ID, "missing"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.inserts).toEqual([]);

    setup = makeDb([
      ...accessSelects(group, userIds),
      [{ id: "weird", email: "weird@example.com", role: "superadmin" }],
    ]);
    await expect(
      addParticipant(member("owner"), GROUP_ID, "weird"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.inserts).toEqual([]);

    setup = makeDb([
      ...accessSelects(group, userIds),
      [{ id: "owner", email: "owner@example.com", role: "member" }],
    ]);
    await expect(
      addParticipant(member("owner"), GROUP_ID, "owner"),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(setup.state.inserts).toEqual([]);

    const participants = [
      participantDisplay("owner", "Owner"),
      participantDisplay("p1", "P1"),
    ];
    setup = makeDb(
      [
        ...accessSelects(group, userIds),
        [{ id: "p1", email: "p1@example.com", role: "member" }],
        ...snapshotSelects(group, participants),
      ],
    );
    const snapshot = await addParticipant(member("owner"), GROUP_ID, " p1 ");
    expect(snapshot.group.participants.map((participant) => participant.id)).toEqual([
      "owner",
      "p1",
    ]);
    expect(setup.state.inserts).toHaveLength(1);
    expect(setup.state.inserts[0].table).toBe(billSplitParticipants);
    expect(setup.state.inserts[0].values).toEqual({
      splitId: GROUP_ID,
      userId: "p1",
    });
  });

  it("blocks removing the owner or a participant referenced by entries", async () => {
    const group = groupRow({ ownerId: "owner" });
    const userIds = ["owner", "p1", "p2", "p3"];

    let setup = makeDb(accessSelects(group, userIds));
    await expect(
      removeParticipant(member("owner"), GROUP_ID, "owner"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.deletes).toEqual([]);

    setup = makeDb(accessSelects(group, userIds));
    await expect(
      removeParticipant(member("owner"), GROUP_ID, "ghost"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(setup.state.deletes).toEqual([]);

    setup = makeDb([
      ...accessSelects(group, userIds),
      [{ id: ENTRY_ID }],
    ]);
    await expect(
      removeParticipant(member("owner"), GROUP_ID, "p1"),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Participant is referenced by additions and cannot be removed",
    });
    expect(setup.state.deletes).toEqual([]);

    setup = makeDb([
      ...accessSelects(group, userIds),
      [],
      [{ entryId: ENTRY_ID }],
    ]);
    await expect(
      removeParticipant(member("owner"), GROUP_ID, "p1"),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Participant is referenced by additions and cannot be removed",
    });
    expect(setup.state.deletes).toEqual([]);

    const remaining = [
      participantDisplay("owner", "Owner"),
      participantDisplay("p1", "P1"),
      participantDisplay("p3", "P3"),
    ];
    setup = makeDb([
      ...accessSelects(group, userIds),
      [],
      [],
      ...snapshotSelects(group, remaining),
    ]);
    const snapshot = await removeParticipant(member("owner"), GROUP_ID, "p2");
    expect(
      snapshot.group.participants.map((participant) => participant.id),
    ).toEqual(["owner", "p1", "p3"]);
    expect(setup.state.deletes).toHaveLength(1);
    expect(setup.state.deletes[0].table).toBe(billSplitParticipants);
  });

  it("creates entries on another participant's behalf and rejects non-participant payers/involved", async () => {
    const group = groupRow({ ownerId: "owner" });
    const userIds = ["owner", "adder", "payer", "other"];
    const input = {
      paidById: "payer",
      involvedUserIds: ["owner", "adder"],
      amountPence: 1001,
      note: " Snacks ",
    };

    let setup = makeDb(
      [
        ...accessSelects(group, userIds),
        ...snapshotSelects(
          group,
          [
            participantDisplay("adder", "Adder"),
            participantDisplay("other", "Other"),
            participantDisplay("owner", "Owner"),
            participantDisplay("payer", "Payer"),
          ],
          [
            entryRow({
              paidById: "payer",
              createdById: "adder",
              amountPence: 1001,
              note: "Snacks",
            }),
          ],
          [
            { entryId: ENTRY_ID, userId: "adder" },
            { entryId: ENTRY_ID, userId: "owner" },
          ],
        ),
      ],
      { insertResults: [[{ id: ENTRY_ID }]] },
    );

    const snapshot = await createEntry(member("adder"), GROUP_ID, input);
    expect(setup.state.inserts).toHaveLength(2);
    expect(setup.state.inserts[0].table).toBe(billSplitEntries);
    expect(entryValues(setup.state, 0)).toEqual({
      splitId: GROUP_ID,
      paidById: "payer",
      createdById: "adder",
      amountPence: 1001,
      note: "Snacks",
    });
    expect(setup.state.inserts[1].table).toBe(billSplitEntryParticipants);
    expect(setup.state.inserts[1].values).toEqual([
      { entryId: ENTRY_ID, userId: "adder" },
      { entryId: ENTRY_ID, userId: "owner" },
    ]);
    expect(snapshot.entries).toHaveLength(1);
    expect(snapshot.entries[0].createdById).toBe("adder");
    expect(snapshot.balances).toEqual([
      { userId: "adder", balancePence: -501 },
      { userId: "other", balancePence: 0 },
      { userId: "owner", balancePence: -500 },
      { userId: "payer", balancePence: 1001 },
    ]);
    expect(snapshot.settlements).toEqual([
      { fromUserId: "adder", toUserId: "payer", amountPence: 501 },
      { fromUserId: "owner", toUserId: "payer", amountPence: 500 },
    ]);

    setup = makeDb(accessSelects(group, userIds));
    await expect(
      createEntry(member("adder"), GROUP_ID, {
        paidById: "stranger",
        involvedUserIds: ["adder"],
        amountPence: 100,
        note: "Bad payer",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.inserts).toEqual([]);

    setup = makeDb(accessSelects(group, userIds));
    await expect(
      createEntry(member("adder"), GROUP_ID, {
        paidById: "adder",
        involvedUserIds: ["adder", "stranger"],
        amountPence: 100,
        note: "Bad involved",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.inserts).toEqual([]);

    const adminGroup = groupRow({ ownerId: "owner" });
    const adminParticipants = [
      participantDisplay("owner", "Owner"),
      participantDisplay("payer", "Payer"),
    ];
    setup = makeDb(
      [
        ...accessSelects(adminGroup, ["owner", "payer"]),
        ...snapshotSelects(
          adminGroup,
          adminParticipants,
          [
            entryRow({
              paidById: "payer",
              createdById: "admin",
              amountPence: 500,
              note: "Admin add",
            }),
          ],
          [{ entryId: ENTRY_ID, userId: "owner" }],
        ),
      ],
      { insertResults: [[{ id: ENTRY_ID }]] },
    );
    const adminSnapshot = await createEntry(admin("admin"), GROUP_ID, {
      paidById: "payer",
      involvedUserIds: ["owner"],
      amountPence: 500,
      note: "Admin add",
    });
    expect(entryValues(setup.state, 0).createdById).toBe("admin");
    expect(adminSnapshot.entries[0].createdById).toBe("admin");
  });

  it("allows only owner, entry creator, or admin to edit/delete, preserving createdById", async () => {
    const group = groupRow({ ownerId: "owner" });
    const userIds = ["owner", "adder", "payer"];
    const participants = [
      participantDisplay("adder", "Adder"),
      participantDisplay("owner", "Owner"),
      participantDisplay("payer", "Payer"),
    ];
    const baseEntry = entryRow({
      paidById: "payer",
      createdById: "adder",
    });
    const input = {
      paidById: "owner",
      involvedUserIds: ["owner"],
      amountPence: 1200,
      note: " Updated ",
    };

    let setup = makeDb([
      ...accessSelects(group, userIds),
      [baseEntry],
    ]);
    await expect(
      updateEntry(member("payer"), GROUP_ID, ENTRY_ID, input),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(setup.state.updates).toEqual([]);
    expect(setup.state.inserts).toEqual([]);
    expect(setup.state.deletes).toEqual([]);

    setup = makeDb([
      ...accessSelects(group, userIds),
      [baseEntry],
    ]);
    await expect(
      deleteEntry(member("payer"), GROUP_ID, ENTRY_ID),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(setup.state.deletes).toEqual([]);

    for (const actor of [member("adder"), member("owner"), admin("admin")]) {
      const updatedEntry = entryRow({
        paidById: "owner",
        createdById: "adder",
        amountPence: 1200,
        note: "Updated",
      });
      setup = makeDb([
        ...accessSelects(group, userIds),
        [baseEntry],
        ...snapshotSelects(
          group,
          participants,
          [updatedEntry],
          [{ entryId: ENTRY_ID, userId: "owner" }],
        ),
      ]);
      const snapshot = await updateEntry(actor, GROUP_ID, ENTRY_ID, input);
      expect(snapshot.entries[0]).toMatchObject({
        id: ENTRY_ID,
        paidById: "owner",
        createdById: "adder",
        amountPence: 1200,
        note: "Updated",
      });
      expect(setup.state.updates).toHaveLength(1);
      expect(setup.state.updates[0].table).toBe(billSplitEntries);
      const updateValues = setup.state.updates[0].values as Record<
        string,
        unknown
      >;
      expect(updateValues).not.toHaveProperty("createdById");
      expect(updateValues).toMatchObject({
        paidById: "owner",
        amountPence: 1200,
        note: "Updated",
      });
      expect(updateValues.updatedAt).toBeInstanceOf(Date);
      expect(setup.state.deletes).toHaveLength(1);
      expect(setup.state.deletes[0].table).toBe(billSplitEntryParticipants);
      expect(setup.state.inserts).toHaveLength(1);
      expect(setup.state.inserts[0].table).toBe(billSplitEntryParticipants);
      expect(setup.state.inserts[0].values).toEqual([
        { entryId: ENTRY_ID, userId: "owner" },
      ]);
    }

    setup = makeDb([
      ...accessSelects(group, userIds),
      [baseEntry],
    ]);
    await expect(
      updateEntry(member("adder"), GROUP_ID, ENTRY_ID, {
        paidById: "stranger",
        involvedUserIds: ["owner"],
        amountPence: 1200,
        note: "Bad",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(setup.state.updates).toEqual([]);
    expect(setup.state.deletes).toEqual([]);
    expect(setup.state.inserts).toEqual([]);

    setup = makeDb([...accessSelects(group, userIds), []]);
    await expect(
      updateEntry(member("adder"), GROUP_ID, ENTRY_ID, input),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    setup = makeDb([...accessSelects(group, userIds), []]);
    await expect(
      deleteEntry(member("adder"), GROUP_ID, ENTRY_ID),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    for (const actor of [member("adder"), member("owner"), admin("admin")]) {
      setup = makeDb([
        ...accessSelects(group, userIds),
        [baseEntry],
        ...snapshotSelects(group, participants, [], []),
      ]);
      const snapshot = await deleteEntry(actor, GROUP_ID, ENTRY_ID);
      expect(snapshot.entries).toEqual([]);
      expect(setup.state.deletes).toHaveLength(1);
      expect(setup.state.deletes[0].table).toBe(billSplitEntries);
    }
  });

  it("lists only non-guest members without emails", async () => {
    vi.stubEnv("ADMIN_EMAIL", "boss@example.com");
    makeDb([
      [
        {
          id: "m1",
          name: "Zoe",
          email: "zoe@example.com",
          nickname: "Zee",
          role: "member",
        },
        {
          id: "a1",
          name: "Amy",
          email: "amy@example.com",
          nickname: null,
          role: "admin",
        },
        {
          id: "p1",
          name: "Bob",
          email: " Boss@Example.com ",
          nickname: "Bobby",
          role: "guest",
        },
        {
          id: "g1",
          name: "Gus",
          email: "gus@example.com",
          nickname: null,
          role: "guest",
        },
        {
          id: "w1",
          name: "Wendy",
          email: "wendy@example.com",
          nickname: null,
          role: "superadmin",
        },
      ],
    ]);

    const members = await listMembers();
    expect(members).toEqual([
      { id: "a1", name: "Amy", nickname: null },
      { id: "p1", name: "Bob", nickname: "Bobby" },
      { id: "m1", name: "Zoe", nickname: "Zee" },
    ]);
    for (const item of members) {
      expect(Object.keys(item).sort()).toEqual(["id", "name", "nickname"]);
    }
    expect(JSON.stringify(members)).not.toContain("example.com");
  });

  it("lists only participant groups for members and all groups for admins newest first", async () => {
    const older = groupRow({
      id: GROUP_ID,
      name: "Older",
      ownerId: "owner",
      createdAt: new Date("2027-01-01T09:00:00.000Z"),
    });
    const newer = groupRow({
      id: NEW_GROUP_ID,
      name: "Newer",
      ownerId: "u1",
      createdAt: new Date("2027-01-03T09:00:00.000Z"),
    });
    const participantRows = [
      { splitId: GROUP_ID, userId: "u1" },
      { splitId: GROUP_ID, userId: "owner" },
      { splitId: NEW_GROUP_ID, userId: "u1" },
    ];
    const entryRows = [
      { splitId: GROUP_ID },
      { splitId: GROUP_ID },
    ];

    makeDb([[older, newer], participantRows, entryRows]);
    const memberGroups = await listGroupsForUser(member("u1"));
    expect(memberGroups).toEqual([
      {
        id: NEW_GROUP_ID,
        name: "Newer",
        ownerId: "u1",
        participantCount: 1,
        entryCount: 0,
        isParticipant: true,
        isOwner: true,
      },
      {
        id: GROUP_ID,
        name: "Older",
        ownerId: "owner",
        participantCount: 2,
        entryCount: 2,
        isParticipant: true,
        isOwner: false,
      },
    ]);

    makeDb([[older, newer], participantRows, entryRows]);
    const adminGroups = await listGroupsForUser(admin("admin"));
    expect(adminGroups).toEqual([
      {
        id: NEW_GROUP_ID,
        name: "Newer",
        ownerId: "u1",
        participantCount: 1,
        entryCount: 0,
        isParticipant: false,
        isOwner: false,
      },
      {
        id: GROUP_ID,
        name: "Older",
        ownerId: "owner",
        participantCount: 2,
        entryCount: 2,
        isParticipant: false,
        isOwner: false,
      },
    ]);
  });
});
