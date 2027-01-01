import { and, asc, count, desc, eq, isNull, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import {
  codenamesAgreements,
  codenamesCards,
  codenamesGames,
  codenamesRoomMembers,
  codenamesRooms,
  user,
} from "@/db/schema";
import { BOARD_SIZE, getCodenamesConfig } from "@/lib/codenames/config";
import { isCodenamesRoomId } from "@/lib/codenames/ids";
import {
  CodenamesError,
  type CardColor,
  type FullRoomState,
  type RoomStatus,
  type RoomSummary,
  type Team,
} from "@/lib/codenames/types";

type DbClient = PgDatabase<PgQueryResultHKT, typeof import("@/db/schema")>;

function asRoomStatus(value: string): RoomStatus {
  return value as RoomStatus;
}

function asTeam(value: string | null): Team | null {
  return value as Team | null;
}

function asCardColor(value: string | null): CardColor | null {
  return value as CardColor | null;
}

function parseDate(value: string, fallback: Date): Date {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

export function toRoomSummary(row: {
  id: string;
  status: string;
  createdAt: Date;
  playerCount: number;
}): RoomSummary {
  const { maxPlayers } = getCodenamesConfig();
  const countValue = Number.isFinite(row.playerCount)
    ? Math.trunc(row.playerCount)
    : 0;

  return {
    id: row.id,
    status: asRoomStatus(row.status),
    playerCount: Math.max(0, Math.min(maxPlayers, countValue)),
    maxPlayers,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listRooms(): Promise<RoomSummary[]> {
  const rows = await getDb()
    .select({
      id: codenamesRooms.id,
      status: codenamesRooms.status,
      createdAt: codenamesRooms.createdAt,
      playerCount: count(codenamesRoomMembers.userId),
    })
    .from(codenamesRooms)
    .leftJoin(
      codenamesRoomMembers,
      eq(codenamesRoomMembers.roomId, codenamesRooms.id),
    )
    .groupBy(codenamesRooms.id)
    .orderBy(asc(codenamesRooms.createdAt));

  return rows.map((row) => toRoomSummary(row));
}

export async function getRoomForUser(
  userId: string,
): Promise<{ roomId: string; status: RoomStatus; hasLeft: boolean } | null> {
  const [row] = await getDb()
    .select({
      roomId: codenamesRooms.id,
      status: codenamesRooms.status,
      leftAt: codenamesRoomMembers.leftAt,
    })
    .from(codenamesRoomMembers)
    .innerJoin(
      codenamesRooms,
      eq(codenamesRooms.id, codenamesRoomMembers.roomId),
    )
    .where(eq(codenamesRoomMembers.userId, userId))
    .orderBy(desc(codenamesRooms.createdAt))
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    roomId: row.roomId,
    status: asRoomStatus(row.status),
    hasLeft: row.leftAt !== null,
  };
}

export async function getUserAuthState(
  userId: string,
): Promise<{ email: string; role: string } | null> {
  const [row] = await getDb()
    .select({ email: user.email, role: user.role })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);

  if (!row) {
    return null;
  }

  return { email: row.email, role: row.role };
}

export async function createRoom(userId: string): Promise<string> {
  const { maxRooms } = getCodenamesConfig();

  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`,
    );
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('codenames_rooms'))`,
    );

    const [existingMembership] = await tx
      .select({ roomId: codenamesRoomMembers.roomId })
      .from(codenamesRoomMembers)
      .where(eq(codenamesRoomMembers.userId, userId))
      .limit(1);
    if (existingMembership) {
      throw new CodenamesError("Already in a room", "CONFLICT");
    }

    const [roomCountRow] = await tx
      .select({ value: count() })
      .from(codenamesRooms);
    if ((roomCountRow?.value ?? 0) >= maxRooms) {
      throw new CodenamesError("Room limit reached", "CONFLICT");
    }

    const [room] = await tx
      .insert(codenamesRooms)
      .values({ status: "waiting", version: 1 })
      .returning({ id: codenamesRooms.id });

    const [game] = await tx
      .insert(codenamesGames)
      .values({
        roomId: room.id,
        status: "waiting",
        roundNumber: 1,
        version: 1,
      })
      .returning({ id: codenamesGames.id });

    await tx.insert(codenamesCards).values(
      Array.from({ length: BOARD_SIZE }, (_, position) => ({
        gameId: game.id,
        position,
        word: null,
        color: null,
        revealed: false,
      })),
    );

    await tx.insert(codenamesRoomMembers).values({
      roomId: room.id,
      userId,
      team: null,
      isSpymaster: false,
      isReady: false,
    });

    return room.id;
  });
}

export async function joinRoom(
  roomId: string,
  userId: string,
  team?: Team,
): Promise<void> {
  if (!isCodenamesRoomId(roomId)) {
    throw new CodenamesError("Room not found", "NOT_FOUND");
  }
  const { maxPlayers } = getCodenamesConfig();

  await getDb().transaction(async (tx) => {
    const [room] = await tx
      .select({
        id: codenamesRooms.id,
        status: codenamesRooms.status,
        version: codenamesRooms.version,
      })
      .from(codenamesRooms)
      .where(eq(codenamesRooms.id, roomId))
      .for("update");

    if (!room) {
      throw new CodenamesError("Room not found", "NOT_FOUND");
    }

    await tx.execute(
      sql`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`,
    );

    const now = new Date();
    const [existing] = await tx
      .select()
      .from(codenamesRoomMembers)
      .where(
        and(
          eq(codenamesRoomMembers.roomId, roomId),
          eq(codenamesRoomMembers.userId, userId),
        ),
      );

    if (existing) {
      if (existing.leftAt === null) {
        throw new CodenamesError("Already in room", "CONFLICT");
      }

      let restoredIsSpymaster = existing.isSpymaster;
      if (existing.isSpymaster && existing.team !== null) {
        const [activeSpymaster] = await tx
          .select({ userId: codenamesRoomMembers.userId })
          .from(codenamesRoomMembers)
          .where(
            and(
              eq(codenamesRoomMembers.roomId, roomId),
              eq(codenamesRoomMembers.team, existing.team),
              eq(codenamesRoomMembers.isSpymaster, true),
              isNull(codenamesRoomMembers.leftAt),
              ne(codenamesRoomMembers.userId, userId),
            ),
          )
          .limit(1);
        if (activeSpymaster) {
          restoredIsSpymaster = false;
        }
      }

      await tx
        .update(codenamesRoomMembers)
        .set({ leftAt: null, isSpymaster: restoredIsSpymaster })
        .where(
          and(
            eq(codenamesRoomMembers.roomId, roomId),
            eq(codenamesRoomMembers.userId, userId),
          ),
        );
      await tx
        .update(codenamesRoomMembers)
        .set({ isReady: false })
        .where(eq(codenamesRoomMembers.roomId, roomId));
      await tx
        .update(codenamesRooms)
        .set({ version: room.version + 1, updatedAt: now })
        .where(eq(codenamesRooms.id, roomId));
      return;
    }

    const [otherMembership] = await tx
      .select({ roomId: codenamesRoomMembers.roomId })
      .from(codenamesRoomMembers)
      .where(
        and(
          eq(codenamesRoomMembers.userId, userId),
          ne(codenamesRoomMembers.roomId, roomId),
        ),
      )
      .limit(1);
    if (otherMembership) {
      throw new CodenamesError("Already in another room", "CONFLICT");
    }

    const [memberCountRow] = await tx
      .select({ value: count() })
      .from(codenamesRoomMembers)
      .where(eq(codenamesRoomMembers.roomId, roomId));
    if ((memberCountRow?.value ?? 0) >= maxPlayers) {
      throw new CodenamesError("Room is full", "CONFLICT");
    }

    let memberTeam: Team | null = null;
    if (room.status === "playing") {
      if (team !== "red" && team !== "blue") {
        throw new CodenamesError(
          "Choose a team to join a game in progress",
          "BAD_REQUEST",
        );
      }
      memberTeam = team;
    }

    await tx.insert(codenamesRoomMembers).values({
      roomId,
      userId,
      team: memberTeam,
      isSpymaster: false,
      isReady: false,
    });
    await tx
      .update(codenamesRoomMembers)
      .set({ isReady: false })
      .where(eq(codenamesRoomMembers.roomId, roomId));
    await tx
      .update(codenamesRooms)
      .set({ version: room.version + 1, updatedAt: now })
      .where(eq(codenamesRooms.id, roomId));
  });
}

export async function leaveRoom(
  roomId: string,
  userId: string,
): Promise<{ closed: boolean; reserved?: boolean }> {
  if (!isCodenamesRoomId(roomId)) {
    throw new CodenamesError("Room not found", "NOT_FOUND");
  }
  return getDb().transaction(async (tx) => {
    const [room] = await tx
      .select({
        id: codenamesRooms.id,
        status: codenamesRooms.status,
        version: codenamesRooms.version,
      })
      .from(codenamesRooms)
      .where(eq(codenamesRooms.id, roomId))
      .for("update");

    if (!room) {
      throw new CodenamesError("Room not found", "NOT_FOUND");
    }

    const [member] = await tx
      .select()
      .from(codenamesRoomMembers)
      .where(
        and(
          eq(codenamesRoomMembers.roomId, roomId),
          eq(codenamesRoomMembers.userId, userId),
        ),
      );
    if (!member) {
      throw new CodenamesError("Not a room member", "NOT_FOUND");
    }

    const [game] = await tx
      .select({ id: codenamesGames.id })
      .from(codenamesGames)
      .where(eq(codenamesGames.roomId, roomId))
      .orderBy(desc(codenamesGames.roundNumber))
      .limit(1);

    if (game) {
      await tx
        .delete(codenamesAgreements)
        .where(
          and(
            eq(codenamesAgreements.gameId, game.id),
            eq(codenamesAgreements.userId, userId),
          ),
        );
    }

    const otherMembers = await tx
      .select({ userId: codenamesRoomMembers.userId, leftAt: codenamesRoomMembers.leftAt })
      .from(codenamesRoomMembers)
      .where(
        and(
          eq(codenamesRoomMembers.roomId, roomId),
          ne(codenamesRoomMembers.userId, userId),
        ),
      );
    const hasOtherActiveMembers = otherMembers.some(
      (other) => other.leftAt === null,
    );
    const now = new Date();

    if (room.status === "playing" && member.isSpymaster && hasOtherActiveMembers) {
      await tx
        .update(codenamesRoomMembers)
        .set({ leftAt: now })
        .where(
          and(
            eq(codenamesRoomMembers.roomId, roomId),
            eq(codenamesRoomMembers.userId, userId),
          ),
        );
      await tx
        .update(codenamesRoomMembers)
        .set({ isReady: false })
        .where(eq(codenamesRoomMembers.roomId, roomId));
      await tx
        .update(codenamesRooms)
        .set({ version: room.version + 1, updatedAt: now })
        .where(eq(codenamesRooms.id, roomId));
      return { closed: false, reserved: true };
    }

    if (!hasOtherActiveMembers) {
      await tx.delete(codenamesRooms).where(eq(codenamesRooms.id, roomId));
      return { closed: true, reserved: false };
    }

    await tx
      .delete(codenamesRoomMembers)
      .where(
        and(
          eq(codenamesRoomMembers.roomId, roomId),
          eq(codenamesRoomMembers.userId, userId),
        ),
      );
    await tx
      .update(codenamesRoomMembers)
      .set({ isReady: false })
      .where(eq(codenamesRoomMembers.roomId, roomId));
    await tx
      .update(codenamesRooms)
      .set({ version: room.version + 1, updatedAt: now })
      .where(eq(codenamesRooms.id, roomId));

    return { closed: false, reserved: false };
  });
}

async function loadRoomStateWithClient(
  client: DbClient,
  roomId: string,
): Promise<FullRoomState | null> {
  if (!isCodenamesRoomId(roomId)) {
    return null;
  }
  const [room] = await client
    .select()
    .from(codenamesRooms)
    .where(eq(codenamesRooms.id, roomId))
    .limit(1);

  if (!room) {
    return null;
  }

  const memberRows = await client
    .select({
      userId: codenamesRoomMembers.userId,
      name: user.name,
      nickname: user.nickname,
      team: codenamesRoomMembers.team,
      isSpymaster: codenamesRoomMembers.isSpymaster,
      isReady: codenamesRoomMembers.isReady,
      joinedAt: codenamesRoomMembers.joinedAt,
      leftAt: codenamesRoomMembers.leftAt,
    })
    .from(codenamesRoomMembers)
    .innerJoin(user, eq(user.id, codenamesRoomMembers.userId))
    .where(eq(codenamesRoomMembers.roomId, roomId))
    .orderBy(
      asc(codenamesRoomMembers.joinedAt),
      asc(codenamesRoomMembers.userId),
    );

  const [game] = await client
    .select()
    .from(codenamesGames)
    .where(eq(codenamesGames.roomId, roomId))
    .orderBy(desc(codenamesGames.roundNumber))
    .limit(1);

  let gameState: FullRoomState["game"] = null;
  if (game) {
    const cardRows = await client
      .select({
        position: codenamesCards.position,
        word: codenamesCards.word,
        color: codenamesCards.color,
        revealed: codenamesCards.revealed,
      })
      .from(codenamesCards)
      .where(eq(codenamesCards.gameId, game.id))
      .orderBy(asc(codenamesCards.position));

    const agreementRows = await client
      .select({
        userId: codenamesAgreements.userId,
        position: codenamesAgreements.position,
      })
      .from(codenamesAgreements)
      .where(eq(codenamesAgreements.gameId, game.id))
      .orderBy(
        asc(codenamesAgreements.position),
        asc(codenamesAgreements.userId),
      );

    gameState = {
      id: game.id,
      status: asRoomStatus(game.status),
      roundNumber: game.roundNumber,
      startingTeam: asTeam(game.startingTeam),
      activeTeam: asTeam(game.activeTeam),
      clueWord: game.clueWord,
      clueNumber: game.clueNumber,
      guessesUsed: game.guessesUsed,
      selectedPosition: game.selectedPosition,
      winnerTeam: asTeam(game.winnerTeam),
      version: game.version,
      createdAt: game.createdAt.toISOString(),
      startedAt: game.startedAt ? game.startedAt.toISOString() : null,
      finishedAt: game.finishedAt ? game.finishedAt.toISOString() : null,
      cards: cardRows.map((card) => ({
        position: card.position,
        word: card.word,
        color: asCardColor(card.color),
        revealed: card.revealed,
      })),
      agreements: agreementRows.map((agreement) => ({
        userId: agreement.userId,
        position: agreement.position,
      })),
    };
  }

  return {
    room: {
      id: room.id,
      status: asRoomStatus(room.status),
      version: room.version,
      createdAt: room.createdAt.toISOString(),
      updatedAt: room.updatedAt.toISOString(),
    },
    players: memberRows.map((member) => ({
      userId: member.userId,
      name: member.name,
      nickname: member.nickname ?? null,
      team: asTeam(member.team),
      isSpymaster: member.isSpymaster,
      isReady: member.isReady,
      joinedAt: member.joinedAt.toISOString(),
      hasLeft: member.leftAt !== null,
    })),
    game: gameState,
  };
}

export async function loadRoomState(
  roomId: string,
): Promise<FullRoomState | null> {
  return loadRoomStateWithClient(getDb(), roomId);
}

export async function withRoomTransition(
  roomId: string,
  transition: (state: FullRoomState) => FullRoomState,
): Promise<FullRoomState> {
  if (!isCodenamesRoomId(roomId)) {
    throw new CodenamesError("Room not found", "NOT_FOUND");
  }
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM codenames_rooms WHERE id = ${roomId} FOR UPDATE`,
    );

    const state = await loadRoomStateWithClient(tx, roomId);
    if (!state) {
      throw new CodenamesError("Room not found", "NOT_FOUND");
    }

    const next = transition(state);
    if (next.room.id !== roomId) {
      throw new CodenamesError(
        "Transition cannot change the room id",
        "BAD_REQUEST",
      );
    }

    const now = new Date();
    await tx
      .update(codenamesRooms)
      .set({
        status: next.room.status,
        version: next.room.version,
        updatedAt: parseDate(next.room.updatedAt, now),
      })
      .where(eq(codenamesRooms.id, roomId));

    if (next.game) {
      const game = next.game;
      const gameFields = {
        status: game.status,
        roundNumber: game.roundNumber,
        startingTeam: game.startingTeam,
        activeTeam: game.activeTeam,
        clueWord: game.clueWord,
        clueNumber: game.clueNumber,
        guessesUsed: game.guessesUsed,
        selectedPosition: game.selectedPosition,
        winnerTeam: game.winnerTeam,
        version: game.version,
        startedAt: game.startedAt ? parseDate(game.startedAt, now) : null,
        finishedAt: game.finishedAt ? parseDate(game.finishedAt, now) : null,
      };

      await tx
        .insert(codenamesGames)
        .values({
          id: game.id,
          roomId,
          ...gameFields,
          createdAt: parseDate(game.createdAt, now),
        })
        .onConflictDoUpdate({
          target: codenamesGames.id,
          set: gameFields,
        });

      for (const card of game.cards) {
        await tx
          .insert(codenamesCards)
          .values({
            gameId: game.id,
            position: card.position,
            word: card.word,
            color: card.color,
            revealed: card.revealed,
          })
          .onConflictDoUpdate({
            target: [codenamesCards.gameId, codenamesCards.position],
            set: {
              word: card.word,
              color: card.color,
              revealed: card.revealed,
            },
          });
      }

      await tx
        .delete(codenamesAgreements)
        .where(eq(codenamesAgreements.gameId, game.id));
      if (game.agreements.length > 0) {
        await tx.insert(codenamesAgreements).values(
          game.agreements.map((agreement) => ({
            gameId: game.id,
            userId: agreement.userId,
            position: agreement.position,
          })),
        );
      }
    }

    for (const player of next.players) {
      await tx
        .update(codenamesRoomMembers)
        .set({
          team: player.team,
          isSpymaster: player.isSpymaster,
          isReady: player.isReady,
        })
        .where(
          and(
            eq(codenamesRoomMembers.roomId, roomId),
            eq(codenamesRoomMembers.userId, player.userId),
          ),
        );
    }

    return next;
  });
}

export async function getRoomMembership(
  roomId: string,
  userId: string,
): Promise<{
  userId: string;
  team: Team | null;
  isSpymaster: boolean;
  isReady: boolean;
} | null> {
  if (!isCodenamesRoomId(roomId)) {
    return null;
  }
  const [row] = await getDb()
    .select({
      userId: codenamesRoomMembers.userId,
      team: codenamesRoomMembers.team,
      isSpymaster: codenamesRoomMembers.isSpymaster,
      isReady: codenamesRoomMembers.isReady,
    })
    .from(codenamesRoomMembers)
    .where(
      and(
        eq(codenamesRoomMembers.roomId, roomId),
        eq(codenamesRoomMembers.userId, userId),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return {
    userId: row.userId,
    team: asTeam(row.team),
    isSpymaster: row.isSpymaster,
    isReady: row.isReady,
  };
}
