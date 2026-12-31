import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { user } from "@/db/schema";
import {
  effectiveRole,
  isProtectedAdminEmail,
  normalizeEmail,
  type Role,
} from "@/lib/roles";

export type UserSummary = {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
  protected: boolean;
};

export function toUserSummary(row: {
  id: string;
  name: string;
  email: string;
  role: string;
  createdAt: Date;
}): UserSummary {
  const email = normalizeEmail(row.email);
  return {
    id: row.id,
    name: row.name,
    email,
    role: effectiveRole({ email, role: row.role }),
    createdAt: row.createdAt.toISOString(),
    protected: isProtectedAdminEmail(email),
  };
}

const userSummaryColumns = {
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.createdAt,
};

export async function listUsers(): Promise<UserSummary[]> {
  const rows = await getDb()
    .select(userSummaryColumns)
    .from(user)
    .orderBy(desc(user.createdAt));
  return rows.map(toUserSummary);
}

export async function findUserById(id: string): Promise<UserSummary | null> {
  const [row] = await getDb()
    .select(userSummaryColumns)
    .from(user)
    .where(eq(user.id, id));
  return row ? toUserSummary(row) : null;
}

export async function updateUserRole(
  id: string,
  role: Role,
): Promise<UserSummary | null> {
  const [row] = await getDb()
    .update(user)
    .set({ role, updatedAt: new Date() })
    .where(eq(user.id, id))
    .returning(userSummaryColumns);
  return row ? toUserSummary(row) : null;
}

export async function updateUserNickname(
  id: string,
  nickname: string | null,
): Promise<void> {
  await getDb()
    .update(user)
    .set({ nickname, updatedAt: new Date() })
    .where(eq(user.id, id));
}
