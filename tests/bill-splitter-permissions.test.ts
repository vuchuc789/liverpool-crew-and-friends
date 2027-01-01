import { describe, expect, it } from "vitest";
import {
  canAddEntry,
  canManageGroup,
  canModifyEntry,
  canViewSplit,
} from "@/lib/bill-splitter/permissions";

const member = (id: string) => ({ id, role: "member" as const });
const admin = { id: "admin", role: "admin" as const };
const participants = new Set(["owner", "adder", "payer", "other"]);

describe("bill splitter permissions", () => {
  it("lets participants and admins view/add, but hides splits from other members", () => {
    expect(canViewSplit(member("owner"), "owner", participants)).toBe(true);
    expect(canViewSplit(member("stranger"), "owner", participants)).toBe(false);
    expect(canViewSplit(admin, "owner", participants)).toBe(true);
    expect(canAddEntry(member("payer"), participants)).toBe(true);
    expect(canAddEntry(member("stranger"), participants)).toBe(false);
    expect(canAddEntry(admin, participants)).toBe(true);
  });

  it("allows only owner/admin to manage and owner/creator/admin to modify entries", () => {
    expect(canManageGroup(member("owner"), "owner")).toBe(true);
    expect(canManageGroup(member("other"), "owner")).toBe(false);
    expect(canManageGroup(admin, "owner")).toBe(true);
    expect(canModifyEntry(member("adder"), { createdById: "adder" }, "owner")).toBe(true);
    expect(canModifyEntry(member("payer"), { createdById: "adder" }, "owner")).toBe(false);
    expect(canModifyEntry(member("owner"), { createdById: "adder" }, "owner")).toBe(true);
    expect(canModifyEntry(admin, { createdById: "adder" }, "owner")).toBe(true);
  });
});
