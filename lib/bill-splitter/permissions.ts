import type { SessionUser } from "@/lib/authz";

export type BillSplitPermissionUser = Pick<SessionUser, "id" | "role">;

function hasMemberAccess(user: BillSplitPermissionUser): boolean {
  return user.role === "member" || user.role === "admin";
}

export function isBillSplitAdmin(user: BillSplitPermissionUser): boolean {
  return user.role === "admin";
}

export function canViewSplit(
  user: BillSplitPermissionUser,
  ownerId: string,
  participantIds: ReadonlySet<string>,
): boolean {
  if (!hasMemberAccess(user)) return false;
  if (isBillSplitAdmin(user)) return true;
  return user.id === ownerId || participantIds.has(user.id);
}

export function canAddEntry(
  user: BillSplitPermissionUser,
  participantIds: ReadonlySet<string>,
): boolean {
  if (!hasMemberAccess(user)) return false;
  if (isBillSplitAdmin(user)) return true;
  return participantIds.has(user.id);
}

export function canManageGroup(
  user: BillSplitPermissionUser,
  ownerId: string,
): boolean {
  if (!hasMemberAccess(user)) return false;
  if (isBillSplitAdmin(user)) return true;
  return user.id === ownerId;
}

export function canModifyEntry(
  user: BillSplitPermissionUser,
  entry: { createdById: string },
  ownerId: string,
): boolean {
  if (!hasMemberAccess(user)) return false;
  if (isBillSplitAdmin(user)) return true;
  return user.id === ownerId || user.id === entry.createdById;
}
