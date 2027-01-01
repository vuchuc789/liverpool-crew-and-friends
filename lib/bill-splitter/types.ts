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
