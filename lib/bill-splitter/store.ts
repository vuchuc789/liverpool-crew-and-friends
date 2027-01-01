import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import {
  billSplitEntries,
  billSplitEntryParticipants,
  billSplitParticipants,
  billSplits,
  user,
} from "@/db/schema";
import { calculateBalances } from "@/lib/bill-splitter/balances";
import { isBillSplitId } from "@/lib/bill-splitter/ids";
import {
  canAddEntry,
  canManageGroup,
  canModifyEntry,
  canViewSplit,
  isBillSplitAdmin,
  type BillSplitPermissionUser,
} from "@/lib/bill-splitter/permissions";
import { suggestSettlements } from "@/lib/bill-splitter/settlement";
import {
  BillSplitterError,
  type BillSplitEntry,
  type BillSplitEntryInput,
  type BillSplitMember,
  type BillSplitParticipant,
  type BillSplitSnapshot,
  type BillSplitSummary,
} from "@/lib/bill-splitter/types";
import {
  parseEntryInput,
  parseGroupName,
  parseUserId,
} from "@/lib/bill-splitter/validation";
import { effectiveRole } from "@/lib/roles";

type DbClient = PgDatabase<PgQueryResultHKT, typeof import("@/db/schema")>;

type GroupRow = {
  id: string;
  name: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
};

type ParticipantDisplayRow = {
  id: string;
  name: string;
  nickname: string | null;
};

type EntryRow = {
  id: string;
  paidById: string;
  createdById: string;
  amountPence: number;
  note: string;
  createdAt: Date;
  updatedAt: Date;
};

type EntryParticipantRow = {
  entryId: string;
  userId: string;
};

const groupColumns = {
  id: billSplits.id,
  name: billSplits.name,
  ownerId: billSplits.ownerId,
  createdAt: billSplits.createdAt,
  updatedAt: billSplits.updatedAt,
};

const entryColumns = {
  id: billSplitEntries.id,
  paidById: billSplitEntries.paidById,
  createdById: billSplitEntries.createdById,
  amountPence: billSplitEntries.amountPence,
  note: billSplitEntries.note,
  createdAt: billSplitEntries.createdAt,
  updatedAt: billSplitEntries.updatedAt,
};

function badRequest(message: string): BillSplitterError {
  return new BillSplitterError("BAD_REQUEST", message);
}

function forbidden(message = "Forbidden"): BillSplitterError {
  return new BillSplitterError("FORBIDDEN", message);
}

function notFound(message = "Split not found"): BillSplitterError {
  return new BillSplitterError("NOT_FOUND", message);
}

function conflict(message: string): BillSplitterError {
  return new BillSplitterError("CONFLICT", message);
}

function isGuest(viewer: BillSplitPermissionUser): boolean {
  return viewer.role !== "member" && viewer.role !== "admin";
}

function assertMemberViewer(viewer: BillSplitPermissionUser): void {
  if (isGuest(viewer)) {
    throw forbidden("Only members and admins can use the bill splitter");
  }
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function displayName(row: { name: string; nickname: string | null }): string {
  return row.nickname ?? row.name;
}

function sortParticipants<T extends { id: string; name: string; nickname: string | null }>(
  rows: readonly T[],
): T[] {
  return [...rows].sort((a, b) => {
    const nameOrder = compareStrings(
      displayName(a).toLowerCase(),
      displayName(b).toLowerCase(),
    );
    if (nameOrder !== 0) return nameOrder;
    return compareStrings(a.id, b.id);
  });
}

function assertEntryParticipants(
  participantIds: ReadonlySet<string>,
  input: BillSplitEntryInput,
): void {
  if (!participantIds.has(input.paidById)) {
    throw badRequest("Payer must be a current participant");
  }
  for (const userId of input.involvedUserIds) {
    if (!participantIds.has(userId)) {
      throw badRequest("Involved users must be current participants");
    }
  }
}

async function requireVisibleGroup(
  db: DbClient,
  viewer: BillSplitPermissionUser,
  splitId: string,
  options: { lock?: boolean } = {},
): Promise<{ group: GroupRow; participantIds: Set<string> }> {
  assertMemberViewer(viewer);

  const query = db
    .select(groupColumns)
    .from(billSplits)
    .where(eq(billSplits.id, splitId))
    .limit(1);
  const [group] = options.lock ? await query.for("update") : await query;
  if (!group) {
    throw notFound();
  }

  const participantRows = await db
    .select({ userId: billSplitParticipants.userId })
    .from(billSplitParticipants)
    .where(eq(billSplitParticipants.splitId, splitId));
  const participantIds = new Set(participantRows.map((row) => row.userId));

  if (!canViewSplit(viewer, group.ownerId, participantIds)) {
    throw notFound();
  }

  return { group, participantIds };
}

function requireGroupManager(
  viewer: BillSplitPermissionUser,
  group: GroupRow,
): void {
  if (!canManageGroup(viewer, group.ownerId)) {
    throw forbidden("Only the group owner or an admin can manage this group");
  }
}

function buildSnapshot(
  viewer: BillSplitPermissionUser,
  group: GroupRow,
  participantRows: readonly ParticipantDisplayRow[],
  entryRows: readonly EntryRow[],
  entryParticipantRows: readonly EntryParticipantRow[],
): BillSplitSnapshot {
  const sortedParticipants = sortParticipants(participantRows);
  const participants: BillSplitParticipant[] = sortedParticipants.map((row) => ({
    id: row.id,
    name: row.name,
    nickname: row.nickname,
  }));

  const involvedByEntry = new Map<string, string[]>();
  for (const row of entryParticipantRows) {
    const involved = involvedByEntry.get(row.entryId) ?? [];
    involved.push(row.userId);
    involvedByEntry.set(row.entryId, involved);
  }

  const sortedEntries = [...entryRows].sort((a, b) => {
    const timeOrder = b.createdAt.getTime() - a.createdAt.getTime();
    if (timeOrder !== 0) return timeOrder;
    return compareStrings(a.id, b.id);
  });

  const entries: BillSplitEntry[] = sortedEntries.map((row) => ({
    id: row.id,
    paidById: row.paidById,
    involvedUserIds: (involvedByEntry.get(row.id) ?? [])
      .slice()
      .sort(compareStrings),
    amountPence: row.amountPence,
    note: row.note,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  const participantIds = participants.map((participant) => participant.id);
  const participantIdSet = new Set(participantIds);
  const balances = calculateBalances(participantIds, entries);
  const settlements = suggestSettlements(balances);

  return {
    group: {
      id: group.id,
      name: group.name,
      ownerId: group.ownerId,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
      participants,
    },
    entries,
    balances,
    settlements,
    viewer: {
      id: viewer.id,
      role: viewer.role === "admin" ? "admin" : "member",
      isParticipant: participantIdSet.has(viewer.id),
      canManageGroup: canManageGroup(viewer, group.ownerId),
      canAddEntry: canAddEntry(viewer, participantIdSet),
      canManageParticipants: canManageGroup(viewer, group.ownerId),
    },
  };
}

async function loadSnapshotForViewer(
  db: DbClient,
  viewer: BillSplitPermissionUser,
  splitId: string,
): Promise<BillSplitSnapshot | null> {
  const [group] = await db
    .select(groupColumns)
    .from(billSplits)
    .where(eq(billSplits.id, splitId))
    .limit(1);
  if (!group) {
    return null;
  }

  const participantRows = await db
    .select({
      id: user.id,
      name: user.name,
      nickname: user.nickname,
    })
    .from(billSplitParticipants)
    .innerJoin(user, eq(user.id, billSplitParticipants.userId))
    .where(eq(billSplitParticipants.splitId, splitId));
  const participantIds = new Set(participantRows.map((row) => row.id));
  if (!canViewSplit(viewer, group.ownerId, participantIds)) {
    return null;
  }

  const entryRows = await db
    .select(entryColumns)
    .from(billSplitEntries)
    .where(eq(billSplitEntries.splitId, splitId));
  const entryParticipantRows = await db
    .select({
      entryId: billSplitEntryParticipants.entryId,
      userId: billSplitEntryParticipants.userId,
    })
    .from(billSplitEntryParticipants)
    .innerJoin(
      billSplitEntries,
      eq(billSplitEntries.id, billSplitEntryParticipants.entryId),
    )
    .where(eq(billSplitEntries.splitId, splitId));

  return buildSnapshot(
    viewer,
    group,
    participantRows,
    entryRows,
    entryParticipantRows,
  );
}

async function requireSnapshot(
  db: DbClient,
  viewer: BillSplitPermissionUser,
  splitId: string,
): Promise<BillSplitSnapshot> {
  const snapshot = await loadSnapshotForViewer(db, viewer, splitId);
  if (!snapshot) {
    throw notFound();
  }
  return snapshot;
}

export async function listMembers(): Promise<BillSplitMember[]> {
  const rows = await getDb()
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      nickname: user.nickname,
      role: user.role,
    })
    .from(user);

  return rows
    .filter((row) => effectiveRole({ email: row.email, role: row.role }) !== "guest")
    .map((row) => ({ id: row.id, name: row.name, nickname: row.nickname }))
    .sort((a, b) => {
      const nameOrder = compareStrings(
        (a.nickname ?? a.name).toLowerCase(),
        (b.nickname ?? b.name).toLowerCase(),
      );
      if (nameOrder !== 0) return nameOrder;
      return compareStrings(a.id, b.id);
    });
}

export async function listGroupsForUser(
  viewer: BillSplitPermissionUser,
): Promise<BillSplitSummary[]> {
  assertMemberViewer(viewer);
  const db = getDb();

  const summaryColumns = {
    id: billSplits.id,
    name: billSplits.name,
    ownerId: billSplits.ownerId,
    createdAt: billSplits.createdAt,
  };

  const rows = isBillSplitAdmin(viewer)
    ? await db
        .select(summaryColumns)
        .from(billSplits)
        .orderBy(desc(billSplits.createdAt), asc(billSplits.id))
    : await db
        .select(summaryColumns)
        .from(billSplits)
        .innerJoin(
          billSplitParticipants,
          eq(billSplitParticipants.splitId, billSplits.id),
        )
        .where(eq(billSplitParticipants.userId, viewer.id))
        .orderBy(desc(billSplits.createdAt), asc(billSplits.id));

  if (rows.length === 0) {
    return [];
  }

  const sortedRows = [...rows].sort((a, b) => {
    const timeOrder = b.createdAt.getTime() - a.createdAt.getTime();
    if (timeOrder !== 0) return timeOrder;
    return compareStrings(a.id, b.id);
  });

  const splitIds = sortedRows.map((row) => row.id);
  const participantRows = await db
    .select({
      splitId: billSplitParticipants.splitId,
      userId: billSplitParticipants.userId,
    })
    .from(billSplitParticipants)
    .where(inArray(billSplitParticipants.splitId, splitIds));
  const entryRows = await db
    .select({ splitId: billSplitEntries.splitId })
    .from(billSplitEntries)
    .where(inArray(billSplitEntries.splitId, splitIds));

  const participantsBySplit = new Map<string, Set<string>>();
  for (const row of participantRows) {
    const set = participantsBySplit.get(row.splitId) ?? new Set<string>();
    set.add(row.userId);
    participantsBySplit.set(row.splitId, set);
  }
  const entryCountBySplit = new Map<string, number>();
  for (const row of entryRows) {
    entryCountBySplit.set(row.splitId, (entryCountBySplit.get(row.splitId) ?? 0) + 1);
  }

  return sortedRows.map((row) => {
    const participants = participantsBySplit.get(row.id) ?? new Set<string>();
    return {
      id: row.id,
      name: row.name,
      ownerId: row.ownerId,
      participantCount: participants.size,
      entryCount: entryCountBySplit.get(row.id) ?? 0,
      isParticipant: participants.has(viewer.id),
      isOwner: row.ownerId === viewer.id,
    };
  });
}

export async function createGroup(
  viewer: BillSplitPermissionUser,
  name: unknown,
): Promise<BillSplitSummary> {
  assertMemberViewer(viewer);
  const trimmedName = parseGroupName(name);

  return getDb().transaction(async (tx) => {
    const [group] = await tx
      .insert(billSplits)
      .values({ name: trimmedName, ownerId: viewer.id })
      .returning(groupColumns);
    await tx.insert(billSplitParticipants).values({
      splitId: group.id,
      userId: viewer.id,
    });

    return {
      id: group.id,
      name: group.name,
      ownerId: group.ownerId,
      participantCount: 1,
      entryCount: 0,
      isParticipant: true,
      isOwner: true,
    };
  });
}

export async function getSnapshotForUser(
  viewer: BillSplitPermissionUser,
  splitId: string,
): Promise<BillSplitSnapshot | null> {
  if (!isBillSplitId(splitId)) {
    return null;
  }
  if (isGuest(viewer)) {
    return null;
  }
  return loadSnapshotForViewer(getDb(), viewer, splitId);
}

export async function renameGroup(
  viewer: BillSplitPermissionUser,
  splitId: string,
  name: unknown,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { group } = await requireVisibleGroup(tx, viewer, splitId, {
      lock: true,
    });
    requireGroupManager(viewer, group);
    const trimmedName = parseGroupName(name);

    await tx
      .update(billSplits)
      .set({ name: trimmedName, updatedAt: new Date() })
      .where(eq(billSplits.id, splitId));

    return requireSnapshot(tx, viewer, splitId);
  });
}

export async function deleteGroup(
  viewer: BillSplitPermissionUser,
  splitId: string,
): Promise<void> {
  if (!isBillSplitId(splitId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  await getDb().transaction(async (tx) => {
    const { group } = await requireVisibleGroup(tx, viewer, splitId, {
      lock: true,
    });
    requireGroupManager(viewer, group);

    await tx.delete(billSplits).where(eq(billSplits.id, splitId));
  });
}

export async function addParticipant(
  viewer: BillSplitPermissionUser,
  splitId: string,
  userId: unknown,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { group, participantIds } = await requireVisibleGroup(
      tx,
      viewer,
      splitId,
      { lock: true },
    );
    requireGroupManager(viewer, group);
    const targetId = parseUserId(userId);

    const [target] = await tx
      .select({ id: user.id, email: user.email, role: user.role })
      .from(user)
      .where(eq(user.id, targetId))
      .limit(1);
    if (!target) {
      throw badRequest("Participant must be an existing member or admin");
    }
    if (effectiveRole({ email: target.email, role: target.role }) === "guest") {
      throw badRequest("Only members and admins can be added as participants");
    }
    if (participantIds.has(target.id)) {
      throw conflict("User is already a participant");
    }

    await tx.insert(billSplitParticipants).values({
      splitId,
      userId: target.id,
    });

    return requireSnapshot(tx, viewer, splitId);
  });
}

export async function removeParticipant(
  viewer: BillSplitPermissionUser,
  splitId: string,
  userId: string,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { group, participantIds } = await requireVisibleGroup(
      tx,
      viewer,
      splitId,
      { lock: true },
    );
    requireGroupManager(viewer, group);
    const targetId = parseUserId(userId);

    if (!participantIds.has(targetId)) {
      throw notFound("Participant not found");
    }
    if (targetId === group.ownerId) {
      throw badRequest("The group owner cannot be removed");
    }

    const [referencedEntry] = await tx
      .select({ id: billSplitEntries.id })
      .from(billSplitEntries)
      .where(
        and(
          eq(billSplitEntries.splitId, splitId),
          or(
            eq(billSplitEntries.paidById, targetId),
            eq(billSplitEntries.createdById, targetId),
          ),
        ),
      )
      .limit(1);
    if (referencedEntry) {
      throw conflict(
        "Participant is referenced by additions and cannot be removed",
      );
    }

    const [involvedEntry] = await tx
      .select({ entryId: billSplitEntryParticipants.entryId })
      .from(billSplitEntryParticipants)
      .innerJoin(
        billSplitEntries,
        eq(billSplitEntries.id, billSplitEntryParticipants.entryId),
      )
      .where(
        and(
          eq(billSplitEntries.splitId, splitId),
          eq(billSplitEntryParticipants.userId, targetId),
        ),
      )
      .limit(1);
    if (involvedEntry) {
      throw conflict(
        "Participant is referenced by additions and cannot be removed",
      );
    }

    await tx
      .delete(billSplitParticipants)
      .where(
        and(
          eq(billSplitParticipants.splitId, splitId),
          eq(billSplitParticipants.userId, targetId),
        ),
      );

    return requireSnapshot(tx, viewer, splitId);
  });
}

export async function createEntry(
  viewer: BillSplitPermissionUser,
  splitId: string,
  inputValue: unknown,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { participantIds } = await requireVisibleGroup(tx, viewer, splitId, {
      lock: true,
    });
    if (!canAddEntry(viewer, participantIds)) {
      throw forbidden("Only participants or admins can add entries");
    }
    const input = parseEntryInput(inputValue);
    assertEntryParticipants(participantIds, input);

    const [entry] = await tx
      .insert(billSplitEntries)
      .values({
        splitId,
        paidById: input.paidById,
        createdById: viewer.id,
        amountPence: input.amountPence,
        note: input.note,
      })
      .returning({ id: billSplitEntries.id });
    await tx.insert(billSplitEntryParticipants).values(
      input.involvedUserIds.map((userId) => ({
        entryId: entry.id,
        userId,
      })),
    );

    return requireSnapshot(tx, viewer, splitId);
  });
}

export async function updateEntry(
  viewer: BillSplitPermissionUser,
  splitId: string,
  entryId: string,
  inputValue: unknown,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId) || !isBillSplitId(entryId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { group, participantIds } = await requireVisibleGroup(
      tx,
      viewer,
      splitId,
      { lock: true },
    );

    const [entry] = await tx
      .select({
        id: billSplitEntries.id,
        createdById: billSplitEntries.createdById,
      })
      .from(billSplitEntries)
      .where(
        and(
          eq(billSplitEntries.id, entryId),
          eq(billSplitEntries.splitId, splitId),
        ),
      )
      .limit(1);
    if (!entry) {
      throw notFound("Entry not found");
    }
    if (!canModifyEntry(viewer, entry, group.ownerId)) {
      throw forbidden(
        "Only the group owner, entry creator, or an admin can modify this entry",
      );
    }

    const input = parseEntryInput(inputValue);
    assertEntryParticipants(participantIds, input);

    await tx
      .update(billSplitEntries)
      .set({
        paidById: input.paidById,
        amountPence: input.amountPence,
        note: input.note,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(billSplitEntries.id, entryId),
          eq(billSplitEntries.splitId, splitId),
        ),
      );
    await tx
      .delete(billSplitEntryParticipants)
      .where(eq(billSplitEntryParticipants.entryId, entryId));
    await tx.insert(billSplitEntryParticipants).values(
      input.involvedUserIds.map((userId) => ({
        entryId,
        userId,
      })),
    );

    return requireSnapshot(tx, viewer, splitId);
  });
}

export async function deleteEntry(
  viewer: BillSplitPermissionUser,
  splitId: string,
  entryId: string,
): Promise<BillSplitSnapshot> {
  if (!isBillSplitId(splitId) || !isBillSplitId(entryId)) {
    throw notFound();
  }
  assertMemberViewer(viewer);

  return getDb().transaction(async (tx) => {
    const { group } = await requireVisibleGroup(tx, viewer, splitId, {
      lock: true,
    });

    const [entry] = await tx
      .select({
        id: billSplitEntries.id,
        createdById: billSplitEntries.createdById,
      })
      .from(billSplitEntries)
      .where(
        and(
          eq(billSplitEntries.id, entryId),
          eq(billSplitEntries.splitId, splitId),
        ),
      )
      .limit(1);
    if (!entry) {
      throw notFound("Entry not found");
    }
    if (!canModifyEntry(viewer, entry, group.ownerId)) {
      throw forbidden(
        "Only the group owner, entry creator, or an admin can delete this entry",
      );
    }

    await tx
      .delete(billSplitEntries)
      .where(
        and(
          eq(billSplitEntries.id, entryId),
          eq(billSplitEntries.splitId, splitId),
        ),
      );

    return requireSnapshot(tx, viewer, splitId);
  });
}
