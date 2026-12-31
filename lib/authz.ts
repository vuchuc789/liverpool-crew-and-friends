import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth-server";
import { effectiveRole, normalizeEmail, type Role } from "@/lib/roles";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  nickname: string | null;
  image: string | null;
  role: Role;
};

type RawSession =
  | {
      user: {
        id: string;
        email: string;
        name: string;
        nickname?: string | null;
        image?: string | null;
        role?: string | null;
      };
    }
  | null
  | undefined;

export function toSessionUser(session: RawSession): SessionUser | null {
  if (!session) {
    return null;
  }
  const raw = session.user;
  const email = normalizeEmail(raw.email);
  const nickname = raw.nickname?.trim() || null;
  return {
    id: raw.id,
    email,
    name: raw.name,
    nickname,
    image: raw.image ?? null,
    role: effectiveRole({ email, role: raw.role ?? "guest" }),
  };
}

export async function getRequestUser(
  request: Request,
): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({
    headers: request.headers,
  });
  return toSessionUser(session);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });
  return toSessionUser(session);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function requireMember(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role === "guest") {
    redirect("/pending");
  }
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireMember();
  if (user.role !== "admin") {
    redirect("/");
  }
  return user;
}
