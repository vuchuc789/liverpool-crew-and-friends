# Tools and Bill Splitter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Tools nav tab and a database-backed bill splitter with even splits, balances, permissions, and least-transaction settlement suggestions.

**Architecture:** Add Drizzle tables for splits, participants, and entries; pure domain modules for money/splitting/balances/settlement/permissions/validation; a Drizzle store enforcing authorization and invariants; JSON route handlers; and member-only App Router pages plus client components for the lobby and detail view.

**Tech Stack:** Next.js 16.5.3 App Router, React 19.3.1, Tailwind CSS 4, TypeScript, Node 26, pnpm 12.31, Drizzle ORM + `pg`/Postgres, Better Auth, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2027-01-01-tools-bill-splitter-design.md`

## Global Constraints

- Stack is fixed: Next.js 16.5.3, React 19.3.1, Tailwind 4, TypeScript, Node 26, pnpm 12.31, Drizzle + Postgres, Better Auth. Do not add dependencies.
- Only `member` and `admin` roles can access Tools pages/APIs. Signed-out: pages redirect `/login`, APIs return `401`. `guest`: pages redirect `/pending`, APIs return `403`.
- Money is stored and calculated in integer pence. Never use floating point for money arithmetic. Display with `Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" })`.
- Limits: group name trimmed 1–80 chars; note trimmed 1–200 chars; amount is a positive safe integer ≤ `100_000_000` pence (£1,000,000).
- Gated pages use `export const instant = false` and `await connection()` before `requireMember()`. API routes use `await connection()` and `getRequestUser(request)`.
- Every mutation is authorized/validated server-side from the session and current Postgres state. Never trust client-supplied permissions, membership, payer, or amounts.
- Participants are existing site users with effective role `member` or `admin` (never `guest`) and never anonymous or free-text names. Never expose emails in bill-splitter payloads.
- Inaccessible split IDs return `NOT_FOUND` / `404` for non-participant members (do not leak existence). Visible but unauthorized actions return `FORBIDDEN` / `403`.
- User FKs from bill-splitter tables use `ON DELETE RESTRICT`; split/entry child rows cascade on group/entry deletion.
- Existing theme tokens (`bg-page`, `bg-card`, `border-line`, `text-ink`, `text-muted`, `bg-pill`, `bg-accent`, `text-accent-ink`) and existing page/lobby layout patterns apply.

## Review Focus

- **Non-participant member probing a split/entry/participant ID:** must get `404`/`NOT_FOUND` or page redirect to `/tools/bill-splitter` without exposing group details, and must never mutate data. Pinned in store, API route, and page guard tests.
- **Penny remainders and bad money input:** splitting `1p`/`1000p` among 3 people, `£1,000,000.01`, decimals with >2 places, zero, negatives, and `£`/commas must yield exact integer shares or `BAD_REQUEST`; never float drift. Pinned in money/splitting/validation tests.
- **Settlement minimality on non-greedy balances:** balances `+600,+400,-300,-300,-400` must produce 3 transfers (greedy produces 4), and every returned plan must zero all balances. Pinned in settlement tests.
- **Removing/demoting referenced people and payer-vs-adder rights:** removing the owner or any participant referenced by an entry must conflict; demoted guests retain history but lose access; only group owner, entry creator, or admin may edit/delete an entry (not merely the payer). Pinned in store, permissions, and client tests.
- **Malformed requests and session/role edges:** malformed JSON, missing fields, malformed UUIDs, guest sessions, and invalid `userId`s must return the mapped `400/401/403/404` before unwanted writes or DB UUID errors. Pinned in guard/route/store tests.

---

### Task 1: Schema, migration, shared types, and IDs

**Files:**
- Create: `db/bill-splitter-schema.ts`
- Modify: `db/schema.ts`
- Create: `lib/bill-splitter/types.ts`
- Create: `lib/bill-splitter/ids.ts`
- Create: `tests/bill-splitter-schema.test.ts`
- Create: `tests/bill-splitter-ids.test.ts`
- Generated: `drizzle/0005_*.sql`, `drizzle/meta/0005_snapshot.json`, `drizzle/meta/_journal.json`

**Interfaces:**
- Consumes: `user` from `db/auth-schema.ts`.
- Produces:
  - Tables `billSplits`, `billSplitParticipants`, `billSplitEntries`, `billSplitEntryParticipants` re-exported from `db/schema.ts`.
  - `BillSplitterErrorCode`, `BillSplitterError` (`code`, `message`), `BillSplitMember`, `BillSplitSummary`, `BillSplitParticipant`, `BillSplitEntry`, `BillSplitEntryInput`, `BillSplitBalance`, `BillSplitTransfer`, `BillSplitSnapshot`.
  - `isBillSplitId(value: string): boolean`.

- [ ] **Step 1: Write failing schema and ID tests**

`tests/bill-splitter-schema.test.ts`:

```ts
import { getTableColumns, getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  billSplitEntries,
  billSplitEntryParticipants,
  billSplitParticipants,
  billSplits,
} from "@/db/schema";

describe("bill splitter schema", () => {
  it("defines split, participant, entry, and entry-participant tables with expected columns", () => {
    expect(getTableName(billSplits)).toBe("bill_splits");
    expect(Object.keys(getTableColumns(billSplits)).sort()).toEqual(
      ["createdAt", "id", "name", "ownerId", "updatedAt"],
    );
    expect(getTableName(billSplitParticipants)).toBe("bill_split_participants");
    expect(Object.keys(getTableColumns(billSplitParticipants)).sort()).toEqual(
      ["joinedAt", "splitId", "userId"],
    );
    expect(getTableName(billSplitEntries)).toBe("bill_split_entries");
    expect(Object.keys(getTableColumns(billSplitEntries)).sort()).toEqual(
      ["amountPence", "createdAt", "createdById", "id", "note", "paidById", "splitId", "updatedAt"],
    );
    expect(getTableName(billSplitEntryParticipants)).toBe(
      "bill_split_entry_participants",
    );
    expect(
      Object.keys(getTableColumns(billSplitEntryParticipants)).sort(),
    ).toEqual(["entryId", "userId"]);
  });

  it("requires non-null amounts, notes, owners, and payers", () => {
    const entries = getTableColumns(billSplitEntries);
    expect(entries.amountPence.notNull).toBe(true);
    expect(entries.note.notNull).toBe(true);
    expect(entries.paidById.notNull).toBe(true);
    expect(entries.createdById.notNull).toBe(true);
    expect(getTableColumns(billSplits).ownerId.notNull).toBe(true);
  });
});
```

`tests/bill-splitter-ids.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { isBillSplitId } from "@/lib/bill-splitter/ids";

describe("isBillSplitId", () => {
  it("accepts canonical UUIDs and rejects malformed ids", () => {
    expect(isBillSplitId("00000000-0000-0000-0000-000000000001")).toBe(true);
    expect(isBillSplitId("split-1")).toBe(false);
    expect(isBillSplitId("")).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/bill-splitter-schema.test.ts tests/bill-splitter-ids.test.ts`
Expected: FAIL because tables and `isBillSplitId` do not exist.

- [ ] **Step 3: Implement schema, types, and IDs**

`lib/bill-splitter/ids.ts`: same UUID regex as `lib/codenames/ids.ts`, exporting `isBillSplitId`.

`lib/bill-splitter/types.ts`:

```ts
export type BillSplitterErrorCode =
  | "BAD_REQUEST"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT";

export class BillSplitterError extends Error {
  readonly code: BillSplitterErrorCode;
  constructor(code: BillSplitterErrorCode, message: string) {
    super(message);
    this.name = "BillSplitterError";
    this.code = code;
  }
}

export type BillSplitMember = { id: string; name: string; nickname: string | null };

export type BillSplitSummary = {
  id: string;
  name: string;
  ownerId: string;
  participantCount: number;
  entryCount: number;
  isParticipant: boolean;
  isOwner: boolean;
};

export type BillSplitParticipant = { id: string; name: string; nickname: string | null };

export type BillSplitEntry = {
  id: string;
  paidById: string;
  involvedUserIds: string[];
  amountPence: number;
  note: string;
  createdById: string;
  createdAt: string;
  updatedAt: string;
};

export type BillSplitEntryInput = {
  paidById: string;
  involvedUserIds: string[];
  amountPence: number;
  note: string;
};

export type BillSplitBalance = { userId: string; balancePence: number };

export type BillSplitTransfer = {
  fromUserId: string;
  toUserId: string;
  amountPence: number;
};

export type BillSplitSnapshot = {
  group: {
    id: string;
    name: string;
    ownerId: string;
    createdAt: string;
    updatedAt: string;
    participants: BillSplitParticipant[];
  };
  entries: BillSplitEntry[];
  balances: BillSplitBalance[];
  settlements: BillSplitTransfer[];
  viewer: {
    id: string;
    role: "member" | "admin";
    isParticipant: boolean;
    canManageGroup: boolean;
    canAddEntry: boolean;
    canManageParticipants: boolean;
  };
};
```

`db/bill-splitter-schema.ts`: define `billSplits`, `billSplitParticipants`, `billSplitEntries`, `billSplitEntryParticipants` with the columns/FKs/indexes from the design (user FKs `onDelete: "restrict"`, split/entry child FKs `onDelete: "cascade"`, composite primary keys, indexes on user/split/entry columns). Re-export all four from `db/schema.ts`.

- [ ] **Step 4: Generate migration and run tests**

Run: `pnpm db:generate`
Expected: creates `drizzle/0005_*.sql`, `drizzle/meta/0005_snapshot.json`, updates `drizzle/meta/_journal.json` with the four tables.

Run: `pnpm vitest run tests/bill-splitter-schema.test.ts tests/bill-splitter-ids.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add db/bill-splitter-schema.ts db/schema.ts lib/bill-splitter/types.ts lib/bill-splitter/ids.ts tests/bill-splitter-schema.test.ts tests/bill-splitter-ids.test.ts drizzle/
git commit -m "add bill splitter schema and shared types"
```

---

### Task 2: Money, splitting, and balances

**Files:**
- Create: `lib/bill-splitter/money.ts`
- Create: `lib/bill-splitter/splitting.ts`
- Create: `lib/bill-splitter/balances.ts`
- Create: `tests/bill-splitter-money.test.ts`
- Create: `tests/bill-splitter-splitting.test.ts`
- Create: `tests/bill-splitter-balances.test.ts`

**Interfaces:**
- Consumes: `BillSplitterError`, `BillSplitBalance` from `lib/bill-splitter/types.ts`.
- Produces:
  - `MAX_AMOUNT_PENCE = 100_000_000`
  - `parsePoundsToPence(input: string): number | null`
  - `formatPence(pence: number): string`
  - `formatPenceInput(pence: number): string`
  - `normalizeInvolvedIds(ids: readonly string[]): string[] | null`
  - `calculateShares(amountPence: number, involvedUserIds: readonly string[]): Record<string, number>`
  - `BillSplitEntryLike = { paidById: string; involvedUserIds: readonly string[]; amountPence: number }`
  - `calculateBalances(participantIds: readonly string[], entries: readonly BillSplitEntryLike[]): BillSplitBalance[]`

- [ ] **Step 1: Write failing tests**

`tests/bill-splitter-money.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  formatPence,
  formatPenceInput,
  parsePoundsToPence,
} from "@/lib/bill-splitter/money";

describe("parsePoundsToPence", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["0.01", 1],
    [" 1000000 ", 100_000_000],
  ])("parses %s to %i pence", (input, expected) => {
    expect(parsePoundsToPence(input)).toBe(expected);
  });

  it.each(["", "0", "0.00", "-1", "12.345", "£12", "1,000", "abc", "1000000.01"])(
    "rejects invalid amount %s",
    (input) => {
      expect(parsePoundsToPence(input)).toBeNull();
    },
  );
});

describe("formatPence", () => {
  it("formats GBP with two decimals", () => {
    expect(formatPence(1250)).toBe("£12.50");
    expect(formatPence(-333)).toBe("-£3.33");
  });

  it("formats an editable pound string without a currency symbol", () => {
    expect(formatPenceInput(1250)).toBe("12.50");
    expect(formatPenceInput(5)).toBe("0.05");
    expect(formatPenceInput(100_000_000)).toBe("1000000.00");
  });
});
```

`tests/bill-splitter-splitting.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { BillSplitterError } from "@/lib/bill-splitter/types";
import {
  calculateShares,
  normalizeInvolvedIds,
} from "@/lib/bill-splitter/splitting";

describe("splitting", () => {
  it("splits evenly and gives remainder pennies to sorted ids", () => {
    expect(calculateShares(1000, ["c", "a", "b"])).toEqual({
      a: 334,
      b: 333,
      c: 333,
    });
    expect(calculateShares(1, ["c", "a", "b"])).toEqual({ a: 1, b: 0, c: 0 });
  });

  it("is independent of input order", () => {
    expect(calculateShares(1000, ["b", "a", "c"])).toEqual(
      calculateShares(1000, ["c", "b", "a"]),
    );
  });

  it("rejects empty or duplicate involved ids", () => {
    expect(normalizeInvolvedIds([])).toBeNull();
    expect(normalizeInvolvedIds(["a", "a"])).toBeNull();
    expect(normalizeInvolvedIds(["b", "a"])).toEqual(["a", "b"]);
    expect(() => calculateShares(100, [])).toThrow(BillSplitterError);
    expect(() => calculateShares(100, ["a", "a"])).toThrow(BillSplitterError);
  });
});
```

`tests/bill-splitter-balances.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { calculateBalances } from "@/lib/bill-splitter/balances";

describe("calculateBalances", () => {
  it("credits payer and debits involved shares, including zero participants", () => {
    expect(
      calculateBalances(["a", "b", "c"], [
        { paidById: "a", involvedUserIds: ["a", "b", "c"], amountPence: 1000 },
      ]),
    ).toEqual([
      { userId: "a", balancePence: 666 },
      { userId: "b", balancePence: -333 },
      { userId: "c", balancePence: -333 },
    ]);
    expect(
      calculateBalances(["a", "b", "c"], [
        { paidById: "a", involvedUserIds: ["b", "c"], amountPence: 1000 },
      ]),
    ).toEqual([
      { userId: "a", balancePence: 1000 },
      { userId: "b", balancePence: -500 },
      { userId: "c", balancePence: -500 },
    ]);
  });

  it("always sums to zero across multiple entries", () => {
    const balances = calculateBalances(["a", "b", "c"], [
      { paidById: "a", involvedUserIds: ["a", "b"], amountPence: 501 },
      { paidById: "b", involvedUserIds: ["b", "c"], amountPence: 777 },
    ]);
    expect(balances.reduce((sum, row) => sum + row.balancePence, 0)).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/bill-splitter-money.test.ts tests/bill-splitter-splitting.test.ts tests/bill-splitter-balances.test.ts`
Expected: FAIL because modules do not exist.

- [ ] **Step 3: Implement money, splitting, and balances**

- `money.ts`: parse directly from digits with `BigInt` (no floats); reject non-matching input, zero, and values over `MAX_AMOUNT_PENCE`. `formatPence` uses `Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(pence / 100)`. `formatPenceInput` builds `${Math.floor(pence / 100)}.${String(pence % 100).padStart(2, "0")}` with integer arithmetic.
- `splitting.ts`: `normalizeInvolvedIds` rejects empty arrays, non-string/empty ids, and duplicates; returns sorted copy. `calculateShares` rejects non-positive/non-safe-integer amounts and invalid involved ids with `BillSplitterError("BAD_REQUEST", ...)`; base share `Math.floor(amount / n)`, first `amount % n` sorted ids get `base + 1`.
- `balances.ts`: initialize all `participantIds` at `0`, credit `paidById` by `amountPence` (if present), debit each involved share (skip unknown ids or let shares apply only to participant map; store never produces unknown ids); return `BillSplitBalance[]` in input participant order.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/bill-splitter-money.test.ts tests/bill-splitter-splitting.test.ts tests/bill-splitter-balances.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/bill-splitter/money.ts lib/bill-splitter/splitting.ts lib/bill-splitter/balances.ts tests/bill-splitter-money.test.ts tests/bill-splitter-splitting.test.ts tests/bill-splitter-balances.test.ts
git commit -m "add bill splitter money, splitting, and balance logic"
```

---

### Task 3: Minimum-transfer settlement algorithm

**Files:**
- Create: `lib/bill-splitter/settlement.ts`
- Create: `tests/bill-splitter-settlement.test.ts`

**Interfaces:**
- Consumes: `BillSplitBalance`, `BillSplitTransfer` from `lib/bill-splitter/types.ts`.
- Produces:
  - `EXACT_SETTLEMENT_LIMIT = 20`
  - `suggestSettlements(balances: readonly BillSplitBalance[]): BillSplitTransfer[]`

- [ ] **Step 1: Write failing settlement tests**

`tests/bill-splitter-settlement.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { suggestSettlements } from "@/lib/bill-splitter/settlement";
import type { BillSplitBalance, BillSplitTransfer } from "@/lib/bill-splitter/types";

function applyTransfers(
  balances: BillSplitBalance[],
  transfers: BillSplitTransfer[],
): Record<string, number> {
  const result = Object.fromEntries(balances.map((b) => [b.userId, b.balancePence]));
  for (const t of transfers) {
    result[t.fromUserId] = (result[t.fromUserId] ?? 0) + t.amountPence;
    result[t.toUserId] = (result[t.toUserId] ?? 0) - t.amountPence;
  }
  return result;
}

describe("suggestSettlements", () => {
  it("returns no transfers when all balances are zero", () => {
    expect(
      suggestSettlements([
        { userId: "a", balancePence: 0 },
        { userId: "b", balancePence: 0 },
      ]),
    ).toEqual([]);
  });

  it("produces a single transfer for one debtor and creditor", () => {
    expect(
      suggestSettlements([
        { userId: "a", balancePence: -1000 },
        { userId: "b", balancePence: 1000 },
      ]),
    ).toEqual([{ fromUserId: "a", toUserId: "b", amountPence: 1000 }]);
  });

  it("uses the exact minimum (3) where greedy would use 4", () => {
    const balances = [
      { userId: "a", balancePence: 600 },
      { userId: "b", balancePence: 400 },
      { userId: "c", balancePence: -300 },
      { userId: "d", balancePence: -300 },
      { userId: "e", balancePence: -400 },
    ];
    const transfers = suggestSettlements(balances);
    expect(transfers).toHaveLength(3);
    expect(applyTransfers(balances, transfers)).toEqual(
      Object.fromEntries(balances.map((b) => [b.userId, 0])),
    );
  });

  it("is deterministic and settles larger groups exactly", () => {
    const balances = [
      { userId: "a", balancePence: 1000 },
      { userId: "b", balancePence: 500 },
      { userId: "c", balancePence: -750 },
      { userId: "d", balancePence: -750 },
    ];
    const first = suggestSettlements(balances);
    expect(first).toEqual(suggestSettlements(balances));
    expect(applyTransfers(balances, first)).toEqual({
      a: 0,
      b: 0,
      c: 0,
      d: 0,
    });
    expect(first).toHaveLength(3);
  });

  it("falls back deterministically when more than 20 balances are non-zero", () => {
    const balances: BillSplitBalance[] = [
      { userId: "debtor", balancePence: -2000 },
      ...Array.from({ length: 20 }, (_, i) => ({
        userId: `creditor-${String(i).padStart(2, "0")}`,
        balancePence: 100,
      })),
    ];
    const transfers = suggestSettlements(balances);
    expect(transfers).toHaveLength(20);
    expect(applyTransfers(balances, transfers)).toEqual(
      Object.fromEntries(balances.map((b) => [b.userId, 0])),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/bill-splitter-settlement.test.ts`
Expected: FAIL because `settlement.ts` does not exist.

- [ ] **Step 3: Implement `suggestSettlements`**

Algorithm required by the spec:

- Filter non-zero balances; if none, return `[]`.
- If `m <= EXACT_SETTLEMENT_LIMIT` (20): compute subset sums and `best[mask] = max over i in mask of best[mask ^ (1 << i)] + (sum(mask) === 0 ? 1 : 0)` over masks. Backtrack chosen masks from `full` to `0`, collecting zero-sum masks; each consecutive pair of nested zero-sum masks defines a zero-sum group. Within each group greedily match largest debtor (negative) to largest creditor (positive), transferring `min(debt, credit)`, tie-break by userId ascending. Emit `fromUserId` debtor → `toUserId` creditor. Total transfers are `m - best[full]`.
- For `m > EXACT_SETTLEMENT_LIMIT`: greedily match largest debtor/creditor across all non-zero balances with same tie-break.
- Determinism: sort tie-breaks by `userId`; do not mutate input.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/bill-splitter-settlement.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/bill-splitter/settlement.ts tests/bill-splitter-settlement.test.ts
git commit -m "add minimum-transfer settlement algorithm"
```

---

### Task 4: Permissions and input validation

**Files:**
- Create: `lib/bill-splitter/permissions.ts`
- Create: `lib/bill-splitter/validation.ts`
- Create: `tests/bill-splitter-permissions.test.ts`
- Create: `tests/bill-splitter-validation.test.ts`

**Interfaces:**
- Consumes: `BillSplitterError`, `BillSplitEntryInput` from `lib/bill-splitter/types.ts`; `SessionUser` type from `lib/authz`; `MAX_AMOUNT_PENCE` from `money.ts`; `normalizeInvolvedIds` from `splitting.ts`.
- Produces:
  - `BillSplitPermissionUser = Pick<SessionUser, "id" | "role">`
  - `isBillSplitAdmin(user): boolean`
  - `canViewSplit(user, ownerId, participantIds: ReadonlySet<string>): boolean`
  - `canAddEntry(user, participantIds: ReadonlySet<string>): boolean`
  - `canManageGroup(user, ownerId): boolean`
  - `canModifyEntry(user, entry: { createdById: string }, ownerId: string): boolean`
  - `parseGroupName(value: unknown): string`
  - `parseNote(value: unknown): string`
  - `parseAmountPence(value: unknown): number`
  - `parseUserId(value: unknown): string`
  - `parseEntryInput(value: unknown): BillSplitEntryInput`

- [ ] **Step 1: Write failing tests**

`tests/bill-splitter-permissions.test.ts`:

```ts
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
```

`tests/bill-splitter-validation.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { BillSplitterError } from "@/lib/bill-splitter/types";
import {
  parseAmountPence,
  parseEntryInput,
  parseGroupName,
  parseNote,
  parseUserId,
} from "@/lib/bill-splitter/validation";

describe("bill splitter validation", () => {
  it("trims group names and enforces 1–80 characters", () => {
    expect(parseGroupName("  Dinner  ")).toBe("Dinner");
    expect(() => parseGroupName("   ")).toThrow(BillSplitterError);
    expect(() => parseGroupName("x".repeat(81))).toThrow(BillSplitterError);
    expect(() => parseGroupName(42)).toThrow(BillSplitterError);
  });

  it("requires a trimmed 1–200 character note", () => {
    expect(parseNote("  Pizza  ")).toBe("Pizza");
    expect(() => parseNote("")).toThrow(BillSplitterError);
    expect(() => parseNote("x".repeat(201))).toThrow(BillSplitterError);
  });

  it("accepts only safe positive integer pence up to the cap", () => {
    expect(parseAmountPence(1250)).toBe(1250);
    expect(parseAmountPence(100_000_000)).toBe(100_000_000);
    for (const value of [0, -1, 12.5, "1250", 100_000_001, Number.NaN]) {
      expect(() => parseAmountPence(value)).toThrow(BillSplitterError);
    }
  });

  it("validates entry inputs and normalizes involved ids", () => {
    expect(
      parseEntryInput({
        paidById: "a",
        involvedUserIds: ["b", "a"],
        amountPence: 500,
        note: "  Taxi ",
      }),
    ).toEqual({
      paidById: "a",
      involvedUserIds: ["a", "b"],
      amountPence: 500,
      note: "Taxi",
    });
    expect(() =>
      parseEntryInput({
        paidById: "a",
        involvedUserIds: [],
        amountPence: 500,
        note: "Taxi",
      }),
    ).toThrow(BillSplitterError);
    expect(() =>
      parseEntryInput({
        paidById: "",
        involvedUserIds: ["a"],
        amountPence: 500,
        note: "Taxi",
      }),
    ).toThrow(BillSplitterError);
    expect(parseUserId("user-1")).toBe("user-1");
    expect(() => parseUserId("")).toThrow(BillSplitterError);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/bill-splitter-permissions.test.ts tests/bill-splitter-validation.test.ts`
Expected: FAIL because modules do not exist.

- [ ] **Step 3: Implement permissions and validation**

Implement signatures exactly as listed in Interfaces. `parseEntryInput` requires a non-array object, checks string non-empty `paidById` via `parseUserId`, array of non-empty strings for `involvedUserIds` normalized by `normalizeInvolvedIds` (reject `null`), `parseAmountPence`, and `parseNote`. All failures throw `BillSplitterError("BAD_REQUEST", message)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/bill-splitter-permissions.test.ts tests/bill-splitter-validation.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/bill-splitter/permissions.ts lib/bill-splitter/validation.ts tests/bill-splitter-permissions.test.ts tests/bill-splitter-validation.test.ts
git commit -m "add bill splitter permissions and validation"
```

---

### Task 5: Drizzle store and snapshot building

**Files:**
- Create: `lib/bill-splitter/store.ts`
- Create: `tests/bill-splitter-store.test.ts`

**Interfaces:**
- Consumes: all prior lib modules; `getDb`; schema tables; `user`; `effectiveRole`.
- Produces:
  - `listMembers(): Promise<BillSplitMember[]>`
  - `listGroupsForUser(viewer: BillSplitPermissionUser): Promise<BillSplitSummary[]>`
  - `createGroup(viewer: BillSplitPermissionUser, name: unknown): Promise<BillSplitSummary>`
  - `getSnapshotForUser(viewer: BillSplitPermissionUser, splitId: string): Promise<BillSplitSnapshot | null>`
  - `renameGroup(viewer, splitId: string, name: unknown): Promise<BillSplitSnapshot>`
  - `deleteGroup(viewer, splitId: string): Promise<void>`
  - `addParticipant(viewer, splitId: string, userId: unknown): Promise<BillSplitSnapshot>`
  - `removeParticipant(viewer, splitId: string, userId: string): Promise<BillSplitSnapshot>`
  - `createEntry(viewer, splitId: string, input: unknown): Promise<BillSplitSnapshot>`
  - `updateEntry(viewer, splitId: string, entryId: string, input: unknown): Promise<BillSplitSnapshot>`
  - `deleteEntry(viewer, splitId: string, entryId: string): Promise<BillSplitSnapshot>`

**Store rules:**
- Malformed split/entry UUIDs: `getSnapshotForUser` returns `null`; other functions throw `BillSplitterError("NOT_FOUND", ...)` before touching the DB.
- Access helper: load split; missing OR viewer is a member who is not a participant → `NOT_FOUND` (snapshot returns `null`). Admin always has access. Guest viewer → `FORBIDDEN`/null.
- `listMembers`: load users `{ id, name, email, nickname, role }`, filter using `effectiveRole(...) !== "guest"`, return `{ id, name, nickname }` sorted by `(nickname ?? name).toLowerCase()` then id; never return email.
- `listGroupsForUser`: member sees only groups where participant; admin sees all; return newest-created first with `participantCount`, `entryCount`, `isParticipant`, `isOwner`.
- `createGroup`: parse name via `parseGroupName`; insert split with owner, insert owner participant; return summary with counts 1/0 and `isParticipant: true, isOwner: true`.
- `getSnapshotForUser`: load group, participants (join user display fields), entries with involved ids, then build snapshot:
  - participants sorted by display name then id;
  - entries newest `createdAt` first then id;
  - `balances = calculateBalances(participantIds, entries)`;
  - `settlements = suggestSettlements(balances)`;
  - viewer capabilities from permissions helpers; `isParticipant` from participant set.
- `renameGroup`/`deleteGroup`: require owner/admin; rename validates name, updates `updatedAt`; delete removes split (cascade handles children).
- `addParticipant`: require owner/admin; `parseUserId`; load target user with email/role; reject missing or effective-role guest with `BAD_REQUEST`; reject already participant with `CONFLICT`; insert membership; return snapshot.
- `removeParticipant`: require owner/admin; target must be participant (`NOT_FOUND` if not); reject target === owner with `BAD_REQUEST`; reject if any entry in split has `paidById = target`, `createdById = target`, or entry-participant row for target, with `CONFLICT("Participant is referenced by additions and cannot be removed")`; delete membership; return snapshot.
- `createEntry`: require viewer participant or admin (participant member check happens in access helper; guest forbidden); parse input; verify `paidById` and every involved id are current participants (`BAD_REQUEST`); insert entry with `createdById = viewer.id` and insert entry-participant rows; return snapshot. Payer need not be involved.
- `updateEntry`: access check; find entry in split (`NOT_FOUND` if absent/malformed); verify `canModifyEntry(viewer, entry, group.ownerId)` (`FORBIDDEN` otherwise); parse input + participant checks; update fields and `updatedAt`, replace entry-participant rows; preserve original `createdById`; return snapshot.
- `deleteEntry`: access check; find entry; `canModifyEntry` check; delete entry (cascade entry participants); return snapshot.
- Any DB validation/mutation ordering must not mutate before all checks pass.

- [ ] **Step 1: Write failing store tests**

Create `tests/bill-splitter-store.test.ts` following `tests/codenames-store.test.ts`'s `vi.hoisted` + `vi.mock("@/db", ...)` chain-mock pattern. Cover these names/assertions:

```ts
// imports store after mocking "@/db"
it("returns null for malformed split ids without touching Postgres", async () => {
  await expect(getSnapshotForUser(member("u1"), "split-1")).resolves.toBeNull();
  await expect(renameGroup(member("u1"), "split-1", "New")).rejects.toMatchObject({ code: "NOT_FOUND" });
  expect(dbMocks.getDb).not.toHaveBeenCalled();
});

it("returns null for a member who is not a participant, but a full admin snapshot for admins", async () => {
  // group owner "owner", participant "p1", viewer "stranger" -> null
  // viewer "stranger" mutations (rename/delete/add/remove/entry create/update/delete)
  // -> reject { code: "NOT_FOUND" }
  // viewer { id: "admin", role: "admin" } -> snapshot.viewer equals
  // { id: "admin", role: "admin", isParticipant: false, canManageGroup: true,
  //   canAddEntry: true, canManageParticipants: true }
});

it("keeps demoted participants in snapshot history while excluding guests from the add picker", async () => {
  // participant row user is now role "guest": snapshot.group.participants includes them,
  // balances include them, viewer.canManageGroup stays true for owner.
  // listMembers excludes role "guest" users (including effectiveRole guests).
});

it("rejects blank group names and creates the group with the owner as participant", async () => {
  await expect(createGroup(member("u1"), "   ")).rejects.toMatchObject({ code: "BAD_REQUEST" });
  // valid call returns { participantCount: 1, entryCount: 0, isParticipant: true, isOwner: true, ... }
});

it("forbids non-owner members from renaming/deleting and allows owners/admins", async () => {
  // participant non-owner renameGroup/deleteGroup -> { code: "FORBIDDEN" }
  // owner and admin succeed
});

it("adds only existing member/admin users and rejects guests and duplicates", async () => {
  // guest target -> { code: "BAD_REQUEST" }; existing participant -> { code: "CONFLICT" }
  // valid member target inserts membership and returns updated snapshot
});

it("blocks removing the owner or a participant referenced by entries", async () => {
  // owner target -> { code: "BAD_REQUEST" }
  // referenced as payer, creator, or involved -> { code: "CONFLICT" }
  // unreferenced participant removal succeeds
});

it("creates entries on another participant's behalf and rejects non-participant payers/involved", async () => {
  // actor "adder" (participant) with paidById "payer" not in involved succeeds;
  // inserted entry has createdById "adder"; snapshot balances/settlements recomputed.
  // non-participant paidById or involved id -> { code: "BAD_REQUEST" }.
  // admin non-participant can create an entry.
});

it("allows only owner, entry creator, or admin to edit/delete, preserving createdById", async () => {
  // payer participant (not creator) -> { code: "FORBIDDEN" }
  // creator and owner and admin -> succeeds; update keeps createdById unchanged
  // missing entry -> { code: "NOT_FOUND" }
});

it("lists only non-guest members without emails", async () => {
  // rows include member, admin-by-role, protected admin via effectiveRole, guest
  // result excludes guest and every item has exactly keys id, name, nickname
});
```

Use minimal chain mocks for select/insert/update/delete; assert unsupported targets do not call insert/update/delete.

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/bill-splitter-store.test.ts`
Expected: FAIL because store does not exist.

- [ ] **Step 3: Implement the store**

Implement the signatures and rules above using Drizzle query builders. Reuse pure helpers from tasks 2–4; do not duplicate permission/money/settlement logic. Use `.returning()` where needed to build snapshots after mutations.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/bill-splitter-store.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/bill-splitter/store.ts tests/bill-splitter-store.test.ts
git commit -m "add bill splitter store and snapshot building"
```

---

### Task 6: API guard, members, and group routes

**Files:**
- Create: `app/api/bill-splitter/guard.ts`
- Create: `app/api/bill-splitter/members/route.ts`
- Create: `app/api/bill-splitter/groups/route.ts`
- Create: `app/api/bill-splitter/groups/[id]/route.ts`
- Create: `tests/bill-splitter-routes-core.test.ts`

**Interfaces:**
- Consumes: `getRequestUser`; `store` functions; `isBillSplitId`; `BillSplitterError`.
- Produces:
  - `getBillSplitterUser(request): Promise<{ user: SessionUser; response?: never } | { user?: never; response: Response }>`
  - `errorResponse(error: unknown): Response` mapping `BAD_REQUEST→400`, `FORBIDDEN→403`, `NOT_FOUND→404`, `CONFLICT→409`; unexpected errors log `console.error("Bill splitter route failed", error)` and return 500 `{ error: "Internal server error" }`.
  - `parseJsonObject(request): Promise<{ value: Record<string, unknown>; response?: never } | { value?: never; response: Response }>` returning 400 for invalid/non-object JSON.
  - Routes: `GET /api/bill-splitter/members`; `GET/POST /api/bill-splitter/groups`; `GET/PATCH/DELETE /api/bill-splitter/groups/[id]`.

**Route contracts:**
- Every handler starts with `await connection()`.
- `members`: `{ members: BillSplitMember[] }`.
- `groups GET`: `{ groups: BillSplitSummary[] }`.
- `groups POST`: body object; calls `createGroup(auth.user, body.name)`; returns `201 { group }`.
- `group GET`: validate UUID else 404 `{ error: "Split not found" }`; snapshot null → 404; else `{ snapshot }`.
- `group PATCH`: validate UUID; JSON body; `renameGroup(auth.user, id, body.name)` → `{ snapshot }`.
- `group DELETE`: validate UUID; `deleteGroup(auth.user, id)` → `{ ok: true }`.

- [ ] **Step 1: Write failing route tests**

Create `tests/bill-splitter-routes-core.test.ts` modeled on `tests/codenames-rooms-routes.test.ts` (`vi.hoisted` mocks for `next/server` `connection`, `@/lib/authz` `getRequestUser`, `@/lib/bill-splitter/store`; dynamic import routes after mocks; spy/silence `console.error`). Include tests named/asserting:

```ts
// guard behavior on GET /api/bill-splitter/groups
it("returns 401 without a session and 403 for guests without calling store", async () => {
  // null -> status 401; guest -> status 403; listGroupsForUser not called
});

it("lists groups for members and includes members list without emails", async () => {
  // GET groups -> 200 { groups: [...] }; GET members -> 200 { members: [...] }
});

it("creates a group from a JSON body with 201 and maps store errors", async () => {
  // POST { name: "Dinner" } -> 201 { group }; malformed JSON -> 400; store BAD_REQUEST -> 400;
  // store CONFLICT -> 409; unexpected Error -> 500 with { error: "Internal server error" }
});

it("validates split UUIDs and returns snapshot or 404 on GET/PATCH/DELETE group", async () => {
  // GET malformed -> 404; getSnapshotForUser null -> 404;
  // GET valid -> 200 { snapshot }; PATCH { name } -> 200 { snapshot };
  // DELETE -> 200 { ok: true }; store FORBIDDEN -> 403
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/bill-splitter-routes-core.test.ts`
Expected: FAIL because routes do not exist.

- [ ] **Step 3: Implement guard and core routes**

Follow `app/api/codenames/rooms/guard.ts` and route-handler param conventions (`params: Promise<{ id: string }>`); `getBillSplitterUser` allows only `member`/`admin`, returns 401 for missing session and 403 for guest. Parsing/validation errors from store are mapped by `errorResponse`.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/bill-splitter-routes-core.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/bill-splitter/guard.ts app/api/bill-splitter/members/route.ts app/api/bill-splitter/groups/route.ts 'app/api/bill-splitter/groups/[id]/route.ts' tests/bill-splitter-routes-core.test.ts
git commit -m "add bill splitter guard and group routes"
```

---

### Task 7: Participant and entry API routes

**Files:**
- Create: `app/api/bill-splitter/groups/[id]/participants/route.ts`
- Create: `app/api/bill-splitter/groups/[id]/participants/[userId]/route.ts`
- Create: `app/api/bill-splitter/groups/[id]/entries/route.ts`
- Create: `app/api/bill-splitter/groups/[id]/entries/[entryId]/route.ts`
- Create: `tests/bill-splitter-routes-entries.test.ts`

**Interfaces:**
- Consumes: guard helpers from Task 6; store functions `addParticipant`, `removeParticipant`, `createEntry`, `updateEntry`, `deleteEntry`; `isBillSplitId`.
- Produces routes:
  - `POST /api/bill-splitter/groups/[id]/participants` body `{ userId }` → `{ snapshot }`
  - `DELETE /api/bill-splitter/groups/[id]/participants/[userId]` → `{ snapshot }`
  - `POST /api/bill-splitter/groups/[id]/entries` body `{ paidById, involvedUserIds, amountPence, note }` → `201 { snapshot }`
  - `PATCH /api/bill-splitter/groups/[id]/entries/[entryId]` same body → `{ snapshot }`
  - `DELETE /api/bill-splitter/groups/[id]/entries/[entryId]` → `{ snapshot }`

**Route rules:**
- Every handler `await connection()`, guard auth, validate split UUID → 404 `{ error: "Split not found" }`; entry routes also validate entry UUID → 404 `{ error: "Addition not found" }`.
- JSON bodies parsed via `parseJsonObject`; pass raw values/body to store (store owns field validation).
- Store `BillSplitterError` goes through `errorResponse`.

- [ ] **Step 1: Write failing route tests**

Create `tests/bill-splitter-routes-entries.test.ts` with the same mock/helper pattern. Include tests named/asserting:

```ts
it("adds and removes participants with owner/admin rules enforced by store", async () => {
  // POST participants { userId: "u2" } -> 200 { snapshot }
  // DELETE participants/u2 -> 200 { snapshot }
  // store FORBIDDEN -> 403; malformed split id -> 404 without store call
});

it("creates entries with 201 and maps validation/conflict errors", async () => {
  // POST entries valid body -> 201 { snapshot }; store BAD_REQUEST -> 400; CONFLICT -> 409
  // malformed JSON -> 400
});

it("updates and deletes entries with UUID validation", async () => {
  // PATCH entries/<uuid> -> 200 { snapshot }; malformed entryId -> 404
  // DELETE entries/<uuid> -> 200 { snapshot }; store NOT_FOUND -> 404
  // guest -> 403, signed out -> 401
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/bill-splitter-routes-entries.test.ts`
Expected: FAIL because routes do not exist.

- [ ] **Step 3: Implement participant and entry routes**

Use dynamic route params `Promise<{ id: string }>` / `Promise<{ id: string; userId: string }>` / `Promise<{ id: string; entryId: string }>`. Pass body fields (`body.userId`, `body`, etc.) to store.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/bill-splitter-routes-entries.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/api/bill-splitter/groups/[id]/participants/route.ts' 'app/api/bill-splitter/groups/[id]/participants/[userId]/route.ts' 'app/api/bill-splitter/groups/[id]/entries/route.ts' 'app/api/bill-splitter/groups/[id]/entries/[entryId]/route.ts' tests/bill-splitter-routes-entries.test.ts
git commit -m "add bill splitter participant and entry routes"
```

---

### Task 8: Header Tools tab, Tools page, and splitter lobby

**Files:**
- Modify: `app/app-header.tsx`
- Modify: `app/header-menu.tsx`
- Modify: `tests/app-header.test.tsx`
- Modify: `tests/header-menu.test.tsx`
- Create: `app/tools/page.tsx`
- Create: `app/tools/bill-splitter/page.tsx`
- Create: `app/tools/bill-splitter/bill-splitter-lobby.tsx`
- Create: `tests/tools-pages.test.tsx`
- Create: `tests/bill-splitter-lobby.test.tsx`

**Interfaces:**
- Consumes: `requireMember`, `AppHeader`, `connection`, `Link`, `useRouter`.
- Produces:
  - Header desktop link `Tools` → `/tools`; mobile menu item `Tools` → `/tools`; `getCurrentLabel` maps `/tools*` → `"Tools"`.
  - `/tools` page with link `Bill splitter` → `/tools/bill-splitter`.
  - `/tools/bill-splitter` page rendering `BillSplitterLobby`.
  - `BillSplitterLobby` client fetching `GET /api/bill-splitter/groups`, creating via `POST /api/bill-splitter/groups` body `{ name }` (response `{ group: { id, ... } }`), navigating to `/tools/bill-splitter/${group.id}`.

**UI copy/behavior:**
- Lobby heading `Bill splitter`, form label `Split name`, button `Create split`, loading text `Loading splits…`, empty state `No splits yet.`, error in `role="alert"`.
- Group card link shows group name, `${participantCount} participants`, `${entryCount} additions`; owner badge text `Owner` where relevant.

- [ ] **Step 1: Write failing tests**

Update `tests/app-header.test.tsx` to assert `screen.getByRole("link", { name: "Tools" }).getAttribute("href") === "/tools"`.

Update `tests/header-menu.test.tsx`: make pathname mock controllable (hoisted `pathnameMock` returning `/` by default), assert menu order/links include `Tools` → `/tools` after `Games`, and add:

```ts
it("shows Tools as the current label on /tools routes", () => {
  pathnameMock.mockReturnValue("/tools/bill-splitter");
  render(<HeaderMenu name="Nick" />);
  expect(screen.getByRole("button", { name: "Menu" }).textContent).toContain("Tools");
});
```

Create `tests/tools-pages.test.tsx` (mirror `tests/pages.test.tsx` guard mocks; mock `@/app/app-header` and `@/app/tools/bill-splitter/bill-splitter-lobby`): tests:
- `/tools` redirects signed-out to `/login`, guest to `/pending`, renders AppHeader + link `Bill splitter` href `/tools/bill-splitter` for members.
- `/tools/bill-splitter` redirects signed-out/guest, renders AppHeader + `bill-splitter-lobby` for members/admins.

Create `tests/bill-splitter-lobby.test.tsx` (mirror `tests/games-lobby.test.tsx`, mock `next/navigation` `useRouter`): tests named/asserting:
- `loads and renders split group summaries` (stub GET returns two groups; expect names, `3 participants`, `5 additions`).
- `creates a split and navigates to its detail page` (stub POST; expect POST body `{ name: "Dinner" }`, push `/tools/bill-splitter/split-1`).
- `shows empty and error states` (empty `No splits yet.`; load 500 shows alert; create 409 shows error and does not navigate).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/app-header.test.tsx tests/header-menu.test.tsx tests/tools-pages.test.tsx tests/bill-splitter-lobby.test.tsx`
Expected: FAIL on missing Tools link/menu/page/lobby.

- [ ] **Step 3: Implement header links, Tools page, splitter page, and lobby**

Use existing page shell/glow/`AppHeader` layout. Follow `app/games/lobby-client.tsx` for `readError`, fetch loading/error/busy patterns and Tailwind token classes. Keep `export const instant = false;` and `await connection();` on both pages.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/app-header.test.tsx tests/header-menu.test.tsx tests/tools-pages.test.tsx tests/bill-splitter-lobby.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/app-header.tsx app/header-menu.tsx tests/app-header.test.tsx tests/header-menu.test.tsx app/tools/page.tsx app/tools/bill-splitter/page.tsx app/tools/bill-splitter/bill-splitter-lobby.tsx tests/tools-pages.test.tsx tests/bill-splitter-lobby.test.tsx
git commit -m "add Tools nav tab, Tools page, and bill splitter lobby"
```

---

### Task 9: Split detail page and read-only snapshot view

**Files:**
- Create: `app/tools/bill-splitter/[splitId]/page.tsx`
- Create: `app/tools/bill-splitter/[splitId]/bill-split-client.tsx`
- Create: `tests/bill-split-page.test.tsx`
- Create: `tests/bill-split-client.test.tsx`

**Interfaces:**
- Consumes: `requireMember`, `connection`, `redirect`, `getSnapshotForUser`, `isBillSplitId`, `formatPence`, `AppHeader`, `BillSplitSnapshot`.
- Produces:
  - Detail page validating UUID and snapshot, redirecting to `/tools/bill-splitter` if malformed/null, rendering `<BillSplitClient initialSnapshot={snapshot} />`.
  - `BillSplitClient({ initialSnapshot }: { initialSnapshot: BillSplitSnapshot })` client component state `snapshot`.

**Read-only UI copy/structure:**
- Back link `← Back to bill splitter` href `/tools/bill-splitter`.
- `<h1>` group name; owner line `Owner: ${displayName(owner)}`.
- People section heading `People`; list display names `nickname ?? name`, owner badge where applicable.
- Additions section heading `Additions`; empty state `No additions yet.`; each entry shows note, `formatPence(amountPence)`, payer display name, involved display names.
- Balances section heading `Balances`; each participant row `${name} is owed ${formatPence(balance)}` for positive, `${name} owes ${formatPence(-balance)}` for negative, `${name} is settled up` for zero.
- Settlement section heading `Suggested transfers`; each `${fromName} pays ${toName} ${formatPence(amountPence)}`; empty state `All settled up.`

- [ ] **Step 1: Write failing tests**

`tests/bill-split-page.test.tsx` (mirror codenames page guard tests; mock `next/server`, `next/navigation`, `@/lib/authz`, `@/lib/bill-splitter/store`, `@/app/app-header`, and the client component, or render with mocked store): tests:
- signed-out → redirect `/login`; guest → `/pending`.
- malformed split ID → redirect `/tools/bill-splitter` without calling store.
- null snapshot → redirect `/tools/bill-splitter`.
- member with snapshot renders AppHeader and `BillSplitClient` with snapshot.

`tests/bill-split-client.test.tsx`: build a `makeSnapshot` fixture (two/three participants, entries, balances, settlements, viewer) and tests:
- `renders group, owner, people, entries, balances, and transfers` with exact copy above, including nickname-over-name display and `£` formatting.
- `renders empty additions and settled-up states` (`No additions yet.`, `All settled up.`, `£0.00` not required; `is settled up`).
- `uses participant balances to label owes vs owed`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/bill-split-page.test.tsx tests/bill-split-client.test.tsx`
Expected: FAIL because page/client do not exist.

- [ ] **Step 3: Implement detail page and read-only client**

Use Promise params as in `app/games/codenames/[roomId]/page.tsx`. Client uses `"use client"`, renders sections using existing card/pill/border tokens. Do not add mutation controls yet.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/bill-split-page.test.tsx tests/bill-split-client.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/tools/bill-splitter/[splitId]/page.tsx' 'app/tools/bill-splitter/[splitId]/bill-split-client.tsx' tests/bill-split-page.test.tsx tests/bill-split-client.test.tsx
git commit -m "add bill split detail page and snapshot view"
```

---

### Task 10: Add, edit, and delete additions UI

**Files:**
- Modify: `app/tools/bill-splitter/[splitId]/bill-split-client.tsx`
- Create: `app/tools/bill-splitter/[splitId]/entry-form.tsx`
- Create: `tests/bill-split-entries-ui.test.tsx`

**Interfaces:**
- Consumes: `parsePoundsToPence`, `formatPence`, `formatPenceInput`, `canModifyEntry`, `BillSplitSnapshot`, `BillSplitEntry`, `BillSplitParticipant`, `useRouter` not yet needed.
- Produces:
  - `EntryForm` client component with props:
    ```ts
    type EntryFormProps = {
      participants: BillSplitParticipant[];
      initialValues?: {
        paidById: string;
        involvedUserIds: string[];
        amountPence: number;
        note: string;
      };
      submitLabel: string;
      onSubmit: (input: BillSplitEntryInput) => Promise<void>;
      onCancel?: () => void;
    };
    ```
  - Required accessible labels/buttons: `Payer` select, `Amount (£)` text input (`inputMode="decimal"`), `Note` input, participant-name checkboxes in involved fieldset, `Select all` button, submit button text from `submitLabel`, optional `Cancel`. Initial amount value uses `formatPenceInput(amountPence)`. Invalid parsed amount shows `role="alert"` text `Enter a valid amount in pounds` and does not call `onSubmit`.
  - Add button label `Add addition`; edit opens form with `submitLabel="Save changes"`; row action accessible names `Edit ${entry.note}` and `Delete ${entry.note}` shown only when `canModifyEntry(snapshot.viewer, entry, snapshot.group.ownerId)`.
  - Add form rendered when `snapshot.viewer.canAddEntry`; default payer = viewer id if participant else first participant; default involved = all participants.
  - Mutations:
    - Add: `POST /api/bill-splitter/groups/${groupId}/entries` body `BillSplitEntryInput`; on success replace snapshot and reset add form; on error show alert.
    - Edit: `PATCH /api/bill-splitter/groups/${groupId}/entries/${entryId}` body `BillSplitEntryInput`; replace snapshot and close editor; error alert.
    - Delete: button opens dialog labelled `Delete this addition?` with buttons `Delete addition` and `Cancel`; confirm calls `DELETE /api/bill-splitter/groups/${groupId}/entries/${entryId}`; success replaces snapshot and closes; error alert. Cancel closes without fetch.
  - Snapshot updates replace state from response `{ snapshot }`.

- [ ] **Step 1: Write failing UI tests**

Create `tests/bill-split-entries-ui.test.tsx` (jsdom, mock fetch following `tests/games-lobby.test.tsx`, fixture snapshot with owner `owner`, participant/creator `adder`, payer `payer`, and admin viewer). Include tests named/asserting:

```ts
it("shows edit/delete only to owner, entry creator, or admin", () => {
  // viewer adder sees Edit/Delete for own entry but not entry created by payer;
  // viewer owner sees both entries' actions; viewer admin sees both.
});

it("adds an entry on another participant's behalf and updates the snapshot", async () => {
  // default payer viewer if participant; choose payer "payer", toggle involved,
  // fill Amount (£) "12.50", Note "Taxi"; click "Add addition";
  // expect POST /api/bill-splitter/groups/split-1/entries body
  // { paidById: "payer", involvedUserIds: ["adder"], amountPence: 1250, note: "Taxi" };
  // response snapshot with new note appears.
});

it("rejects an invalid amount client-side without calling fetch", async () => {
  // Amount "12.345" -> alert "Enter a valid amount in pounds"; no POST.
});

it("edits an entry and closes the editor", async () => {
  // click Edit <note>, change Amount to "20", Note "Updated", Save changes
  // -> PATCH /api/bill-splitter/groups/split-1/entries/entry-1 with amountPence 2000
  // returns snapshot; updated note appears; editor closed.
});

it("confirms before deleting and does not fetch on cancel", async () => {
  // click Delete <note> -> dialog; Cancel closes without DELETE;
  // reopen and confirm Delete addition -> DELETE endpoint; snapshot replaces list.
});

it("shows server errors without losing current entries", async () => {
  // POST returns 409 { error: "..." } -> alert text visible; existing note still visible.
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run tests/bill-split-entries-ui.test.tsx`
Expected: FAIL because add/edit/delete controls and `EntryForm` do not exist.

- [ ] **Step 3: Implement `EntryForm` and wire entry mutations**

Use `parsePoundsToPence` for the amount field; pass pence in API bodies. Disable submit/buttons while requests are pending. Error handling uses local `readError` helper like other clients. Ensure `EntryForm` is keyed/reset after successful add.

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run tests/bill-split-entries-ui.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/tools/bill-splitter/[splitId]/bill-split-client.tsx' 'app/tools/bill-splitter/[splitId]/entry-form.tsx' tests/bill-split-entries-ui.test.tsx
git commit -m "add bill split entry create, edit, and delete UI"
```

---

### Task 11: Participant management and group rename/delete UI

**Files:**
- Modify: `app/tools/bill-splitter/[splitId]/bill-split-client.tsx`
- Modify: `tests/bill-split-client.test.tsx` (mock `next/navigation` once `useRouter` is used)
- Modify: `tests/bill-split-entries-ui.test.tsx` (same mock)
- Create: `tests/bill-split-management-ui.test.tsx`

**Interfaces:**
- Consumes: `BillSplitMember`, permissions flags in snapshot, `useRouter`.
- Produces client behavior:
  - When `viewer.canManageGroup`: rename and delete split controls; inline rename form with label `Split name`, buttons `Rename split`, `Save name`, `Cancel`; `PATCH /api/bill-splitter/groups/${groupId}` body `{ name }` → snapshot. Delete button `Delete split` opens dialog `Delete this split?` with confirm button `Delete split`; `DELETE /api/bill-splitter/groups/${groupId}` → `router.push("/tools/bill-splitter")`. Cancel closes.
  - When `viewer.canManageParticipants`: fetch `GET /api/bill-splitter/members` on mount (only for managers; error alert on failure); show select labelled `Add participant` excluding existing participants, button `Add person` → `POST /api/bill-splitter/groups/${groupId}/participants` body `{ userId }` → snapshot; show remove button `aria-label={`Remove ${displayName}`}` for each non-owner participant → `DELETE /api/bill-splitter/groups/${groupId}/participants/${userId}` → snapshot. Conflicts show server alert. Owner has no remove button.
  - Non-managers see no rename/delete/add/remove controls and do not fetch members.

- [ ] **Step 1: Write failing tests**

Update existing client tests to mock `next/navigation` (`useRouter: () => ({ push: pushMock })`).

Create `tests/bill-split-management-ui.test.tsx` with tests:
- `hides group and participant management from non-owner participants` (no `Rename split`, `Delete split`, `Add participant`, `Remove ...`; fetch not called for `/api/bill-splitter/members`).
- `renames the split inline` (click `Rename split`, input `Split name` -> `Dinner`, click `Save name`; expect PATCH body `{ name: "Dinner" }`; updated heading).
- `deletes the split after confirmation and returns to lobby` (click `Delete split`; dialog `Delete this split?`; confirm; expect DELETE; push `/tools/bill-splitter`; cancel does not fetch).
- `adds an available member and removes an unreferenced participant` (stub GET members returns existing + available; picker excludes existing; click `Add person` expects POST body `{ userId }`; click `Remove <name>` expects DELETE; snapshot updates).
- `shows member-load and removal errors` (GET members 500 → alert; DELETE participant 409 → alert and snapshot remains).

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm vitest run tests/bill-split-client.test.tsx tests/bill-split-entries-ui.test.tsx tests/bill-split-management-ui.test.tsx`
Expected: FAIL because management controls/members fetch do not exist.

- [ ] **Step 3: Implement management controls**

Import `useRouter` from `next/navigation`. Fetch members only when `snapshot.viewer.canManageParticipants`; keep capability-aware UI and server-error alerts. Use the existing delete-confirmation dialog pattern from `app/manage/manage-client.tsx`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm vitest run tests/bill-split-client.test.tsx tests/bill-split-entries-ui.test.tsx tests/bill-split-management-ui.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add 'app/tools/bill-splitter/[splitId]/bill-split-client.tsx' tests/bill-split-client.test.tsx tests/bill-split-entries-ui.test.tsx tests/bill-split-management-ui.test.tsx
git commit -m "add bill split participant and group management UI"
```

---

### Task 12: Full-branch verification

**Files:**
- Verify all changed files; fix any failures found.

**Interfaces:**
- Consumes: all prior tasks.
- Produces: passing quality gates on the branch.

- [ ] **Step 1: Run full quality gates**

Run, in order:

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

Expected: all pass with no errors. Fix any failures in the relevant task's files and rerun.

- [ ] **Step 2: Check generated migration and working tree**

Run: `git status --short` and `ls drizzle/0005_*.sql`
Expected: migration file present and committed; no unexpected/untracked files; `.env.local` remains untracked.

- [ ] **Step 3: Commit any verification fixes**

If any fixes were needed:

```bash
git add <fixed files>
git commit -m "fix bill splitter verification issues"
```
