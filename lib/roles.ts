export const ROLES = ["guest", "member", "admin"] as const;

export type Role = (typeof ROLES)[number];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isRole(value: unknown): value is Role {
  return (
    typeof value === "string" && (ROLES as readonly string[]).includes(value)
  );
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getAdminEmail(): string | null {
  const raw = process.env.ADMIN_EMAIL;
  if (!raw) {
    return null;
  }
  const normalized = normalizeEmail(raw);
  if (!EMAIL_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
}

export function isProtectedAdminEmail(
  email: string | null | undefined,
  adminEmail: string | null = getAdminEmail(),
): boolean {
  if (!email || !adminEmail) {
    return false;
  }
  return normalizeEmail(email) === normalizeEmail(adminEmail);
}

export function effectiveRole(user: {
  email: string;
  role: string;
}): Role {
  if (isProtectedAdminEmail(user.email)) {
    return "admin";
  }
  return isRole(user.role) ? user.role : "guest";
}
