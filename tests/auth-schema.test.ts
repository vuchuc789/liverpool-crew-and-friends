import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { account, media, session, user, verification } from "@/db/schema";

describe("auth schema", () => {
  it("defines the user table", () => {
    const columns = getTableColumns(user);
    expect(Object.keys(columns).sort()).toEqual(
      expect.arrayContaining([
        "createdAt",
        "email",
        "emailVerified",
        "id",
        "image",
        "name",
        "role",
        "updatedAt",
      ]),
    );
    expect(columns.role.default).toBe("guest");
    expect(columns.role.notNull).toBe(true);
  });

  it("defines the session table", () => {
    expect(Object.keys(getTableColumns(session)).sort()).toEqual([
      "createdAt",
      "expiresAt",
      "id",
      "ipAddress",
      "token",
      "updatedAt",
      "userAgent",
      "userId",
    ]);
  });

  it("defines the account table", () => {
    expect(Object.keys(getTableColumns(account)).sort()).toEqual(
      expect.arrayContaining([
        "accessToken",
        "accountId",
        "createdAt",
        "id",
        "idToken",
        "providerId",
        "refreshToken",
        "scope",
        "updatedAt",
        "userId",
      ]),
    );
  });

  it("defines the verification table", () => {
    expect(Object.keys(getTableColumns(verification)).sort()).toEqual([
      "createdAt",
      "expiresAt",
      "id",
      "identifier",
      "updatedAt",
      "value",
    ]);
  });

  it("adds ownerId to media", () => {
    expect(Object.keys(getTableColumns(media))).toContain("ownerId");
  });
});
