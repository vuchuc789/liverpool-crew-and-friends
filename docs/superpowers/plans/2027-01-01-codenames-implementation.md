# Codenames Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the persistent, real-time Codenames game for logged-in members/admins with rooms, team/spymaster picking, shared board drawing, traditional turn rules, role-filtered views, Postgres state, Redis pub/sub, and WebSockets on Vercel.

**Architecture:** Postgres/Drizzle stores rooms, memberships, games, cards, agreements, and clues; a pure game engine/transition layer validates all rules; a thin action service runs transitions inside a locked Postgres transaction and publishes room version invalidations over Redis Cloud pub/sub. Vercel Functions serve `/api/codenames/ws` via `upgradeWebSocket` with Fluid Compute; each instance computes role-filtered snapshots per socket from Postgres (never sending hidden card colors to guessers) and reconnects/resyncs after function-duration closes.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Tailwind CSS 4, TypeScript, Node 26, pnpm 12.31.0, Better Auth, Drizzle ORM + `pg`, Redis Cloud via Vercel Marketplace (`REDIS_URL`, `ioredis`), `@vercel/functions` `upgradeWebSocket` + `ws`, Zod, Vitest + React Testing Library.

**Spec:** `docs/superpowers/specs/2027-01-01-codenames-design.md`

## Global Constraints

- Only authenticated `member`/`admin` users can access games; signed-out pages redirect `/login`, APIs/WS return `401`; `guest` pages redirect `/pending`, APIs/WS return `403`.
- `CODENAMES_MAX_ROOMS` default `2`; `CODENAMES_MAX_PLAYERS` default `10`, minimum `4` players to start; invalid env values fall back/clamp consistently.
- Rooms exist in `waiting` / `playing` / `finished`; any member can create a room under the max room count and join one room at a time; any player can leave any room at any time; last member leaving closes/deletes the room.
- Team picking: red/blue teams, at most one spymaster per team, one guesser per team minimum to start; before start team/spymaster freely change; once playing existing guesser teams and spymaster seats lock; mid-game joiners pick a team as guessers only; randomize balances teams while keeping spymaster flags attached and keeps earliest-joined spymaster if multiple land on a team.
- If a spymaster leaves or disconnects during play, the room pauses until they rejoin/reconnect; their seat stays reserved and no one can claim it.
- Board: 25 words, starting team randomly chosen gets 9/8/7/1 agents/neutral/assassin; server-side random draws; either spymaster can Draw words/Draw map/redraw one word; last draw wins; any board redraw, team/spymaster change, join/leave, or randomize resets both Ready states; both spymasters Ready with valid roster starts the game.
- Clue: single trimmed word + integer 1–9, not matching an unrevealed board word; up to `clueNumber + 1` guesses; wrong-team/neutral ends turn; assassin loses immediately; all own agents revealed wins.
- Guessers select one face-down card at a time; any active-team guesser can change selection (clears agreements); all currently connected active-team guessers (excluding spymaster) must agree before spymaster can reveal; zero connected guessers prevents reveal.
- Never send map/unrevealed card colors/assassin to guessers or the other team in API or WS payloads; every action re-checks session, membership, team, spymaster, state, and turn server-side.
- Postgres is the source of truth; Redis is only for pub/sub real-time fan-out/presence; no in-memory state as source of truth; reconnect/resync from Postgres.
- WebSockets use `@vercel/functions` `upgradeWebSocket()` (requires `ws` package and `await connection()` before upgrade); local WS testing requires `vercel dev` CLI >=54.14.2; clients reconnect when Vercel function max duration closes sockets.
- Redis Cloud via Vercel Marketplace adds `REDIS_URL`; server-only. Keep `cacheComponents: true` behavior: `await connection()` before auth/DB in dynamic pages/routes; `export const instant = false` on request-time auth pages.
- Existing four themes/handwritten styling and Better Auth `nickname ?? name` display naming apply to game UI.

## Review Focus

1. **Hidden information leakage**: guesser/other-team snapshots and WS frames must never contain unrevealed card colors, map, or assassin (task 4/6 tests assert `null`/absent for guessers and full reveal only for spymasters/finished).
2. **Concurrent or out-of-turn actions**: duplicate reveal, two simultaneous selections, stale clients, or non-spymaster clue/reveal/finish must be rejected; Postgres transaction lock + version checks + pure transitions tests (task 3/5).
3. **Spymaster leaves/disconnects mid-game**: room pauses, spymaster seat stays reserved for reuse/reconnect, no one can claim it; if last member leaves room closes (task 3/5 tests).
4. **Roster/Ready invalidation**: any join/leave/team/spymaster change, randomize, or board redraw resets both Ready states; invalid roster blocks start (task 3/5/8 tests).
5. **Mid-game join/leave and agreement consensus**: existing guessers' teams lock while joiners pick a team as guessers; leaving clears agreement; reveal requires all connected active-team guessers agreed and at least one connected guesser (task 3/5 tests).

---

## File Structure

- `lib/codenames/config.ts` — env parsing/constants (`MIN_PLAYERS`, `BOARD_SIZE`, `getCodenamesConfig`).
- `lib/codenames/words.ts` — curated 300+ unique English codeword list.
- `lib/codenames/types.ts` — shared Team/CardColor/status/state/action/projection types, Zod action schema, `CodenamesError`.
- `lib/codenames/engine.ts` — pure random draw/map/redraw, clue validation, reveal resolution, team randomize helpers.
- `db/codenames-schema.ts`, `db/schema.ts` — Drizzle tables + re-export.
- `lib/codenames/store.ts` — room CRUD, membership operations, locked transaction load/persist, state mapping.
- `lib/codenames/transitions.ts` — pure `applyRoomAction` rules for every action.
- `lib/codenames/projection.ts` — `buildRoomSnapshot` role-filtered projection.
- `lib/codenames/redis.ts`, `presence.ts`, `realtime.ts` — lazy Redis client, presence set, pub/sub subscribe/publish.
- `lib/codenames/actions.ts` — `performRoomAction` (transaction + transition + publish), `getRoomSnapshotForUser`, room service wrappers.
- `lib/codenames/ws-hub.ts` — local socket registry, per-room broadcast, action dispatch.
- `app/api/codenames/ws/route.ts` — authenticated WebSocket upgrade route.
- `app/api/codenames/rooms/route.ts`, `app/api/codenames/rooms/[id]/route.ts`, `.../join/route.ts`, `.../leave/route.ts` — lobby/room REST routes.
- `app/games/page.tsx`, `app/games/lobby-client.tsx` — games lobby.
- `app/games/codenames/[roomId]/page.tsx`, `use-codenames-socket.ts`, `codenames-room-client.tsx`, `waiting-view.tsx`, `playing-view.tsx`, `finished-view.tsx` — room screen.
- `app/app-header.tsx`, `app/header-menu.tsx` — link Games to `/games`.
- `.env.example`, `docker-compose.yml`, `README.md` — Redis/config/local WS/Vercel setup.
- Tests: `tests/codenames-*.test.ts(x)`.

---

### Task 1: Dependencies, config, word list, shared types, and pure engine

**Files:**
- Modify: `package.json`, `pnpm-lock.yaml`
- Create: `lib/codenames/config.ts`
- Create: `lib/codenames/words.ts`
- Create: `lib/codenames/types.ts`
- Create: `lib/codenames/engine.ts`
- Test: `tests/codenames-engine.test.ts`
- Test: `tests/codenames-config.test.ts`

**Interfaces:**
- Consumes: `zod`.
- Produces:
  - `const MIN_PLAYERS = 4`, `const BOARD_SIZE = 25`, `const STARTING_AGENTS = 9`, `const OTHER_AGENTS = 8`, `const NEUTRAL_AGENTS = 7`, `const BLACK_AGENTS = 1`
  - `getCodenamesConfig(): { maxRooms: number; maxPlayers: number }`
  - `CODEWORDS: readonly string[]` (>=300 unique lowercase single English words)
  - Types in `@/lib/codenames/types`:
    - `Team = "red" | "blue"`, `CardColor = Team | "neutral" | "black"`, `RoomStatus = "waiting" | "playing" | "finished"`
    - `CodenamesAction` union (exact variants: `select_team {team}`, `toggle_spymaster {enabled}`, `randomize_teams`, `draw_words`, `draw_map`, `redraw_word {position}`, `set_ready {ready}`, `submit_clue {word, number}`, `select_card {position}`, `agree`, `reveal`, `finish_turn`, `play_again`)
    - `FullRoomState = { room: { id: string; status: RoomStatus; version: number; createdAt: string; updatedAt: string }; players: Array<{ userId: string; name: string; nickname: string | null; team: Team | null; isSpymaster: boolean; isReady: boolean; joinedAt: string; hasLeft: boolean }>; game: { id: string; status: RoomStatus; roundNumber: number; startingTeam: Team | null; activeTeam: Team | null; clueWord: string | null; clueNumber: number | null; guessesUsed: number; selectedPosition: number | null; winnerTeam: Team | null; version: number; createdAt: string; startedAt: string | null; finishedAt: string | null; cards: Array<{ position: number; word: string | null; color: CardColor | null; revealed: boolean }>; agreements: Array<{ userId: string; position: number }> } | null }`
    - `RoomSummary = { id: string; status: RoomStatus; playerCount: number; maxPlayers: number; createdAt: string }`
    - `Viewer = { userId: string; isMember: boolean; team: Team | null; isSpymaster: boolean }`
    - `ProjectedCard = { position: number; word: string | null; color: CardColor | null; revealed: boolean }`
    - `RoomSnapshot = { roomId: string; status: RoomStatus; version: number; players: Array<{ userId: string; displayName: string; team: Team | null; isSpymaster: boolean; isReady: boolean; isSelf: boolean; online: boolean; hasLeft: boolean }>; you: { userId: string; team: Team | null; isSpymaster: boolean; isReady: boolean; agreed: boolean }; onlineUserIds: string[]; game: { id: string; status: RoomStatus; roundNumber: number; startingTeam: Team | null; activeTeam: Team | null; clueWord: string | null; clueNumber: number | null; guessesUsed: number; selectedPosition: number | null; winnerTeam: Team | null; map: CardColor[] | null; cards: ProjectedCard[]; agreedUserIds: string[]; canReveal: boolean } | null }`
    - `codenamesActionSchema` Zod discriminated union matching `CodenamesAction`
  - `CodenamesError` class with `code: "BAD_REQUEST" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT"`
  - `otherTeam(team: Team): Team`
  - `drawWords(random?: () => number): string[]`
  - `drawMap(random?: () => number): { startingTeam: Team; colors: CardColor[] }`
  - `redrawWord(words: (string | null)[], position: number, random?: () => number): string[]`
  - `isValidClue(word: string, number: number, unrevealedWords: string[]): boolean`
  - `resolveReveal(input: { activeTeam: Team; cardColor: CardColor; guessesUsed: number; clueNumber: number; ownAgentsRemainingBeforeReveal: number }): { guessesUsed: number; turnEnds: boolean; gameOver: boolean; winnerTeam: Team | null }`
  - `randomizeTeams(players: Array<{ userId: string; joinedAt: string; isSpymaster: boolean }>, random?: () => number): Array<{ userId: string; team: Team; isSpymaster: boolean }>`

- [ ] **Step 1: Install dependencies**

Run: `pnpm add @vercel/functions ioredis ws zod && pnpm add -D @types/ws`

Ensure `@vercel/functions` is >=3.10.0 (for `upgradeWebSocket`).

- [ ] **Step 2: Write failing config/engine tests**

`tests/codenames-config.test.ts`:
- Default `getCodenamesConfig()` with env unset → `{ maxRooms: 2, maxPlayers: 10 }`.
- `CODENAMES_MAX_ROOMS="3"`, `CODENAMES_MAX_PLAYERS="8"` → `{ maxRooms: 3, maxPlayers: 8 }`; invalid/empty/`"abc"`/`"0"`/`"-2"` fall back to defaults; `CODENAMES_MAX_PLAYERS="2"` clamps to `4`.

`tests/codenames-engine.test.ts`:
- `drawWords(fakeRandom)` returns 25 unique words all from `CODEWORDS`; `CODEWORDS.length >= 300`, unique, `/^[a-z]+$/`.
- `drawMap` returns 25 colors: for `startingTeam` counts `red/blue` are 9/8 (or 8/9), neutral 7, black 1; startingTeam is `"red"` when random() returns 0 and `"blue"` when returns 0.99; all 25 positions filled.
- `redrawWord` replaces only the requested position with a word not already present; invalid position or full list throws/returns error (pin `CodenamesError`).
- `isValidClue`: accepts `"apple", 1`, `"APPLE", 9`; rejects `"two words"`, `""`, number `0`/`10`/`1.5`, and a word matching an unrevealed board word case-insensitively (case preserved in error).
- `resolveReveal`: own card with remaining agents >1 and guesses under limit → `turnEnds:false, gameOver:false`; own last agent → `gameOver:true, winnerTeam:activeTeam`; own card reaching `clueNumber+1` guesses → `turnEnds:true`; other-team/neutral → `turnEnds:true`; black → `gameOver:true, winnerTeam:otherTeam` and `turnEnds:true`.
- `randomizeTeams`: balanced team sizes differ ≤1; every player assigned exactly once; spymaster flag preserved when one per team; when two spymasters land on same team, earliest `joinedAt` stays spymaster and other flag cleared.

- [ ] **Step 3: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-config.test.ts tests/codenames-engine.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 4: Implement config, types, words, and engine**

- `config.ts`: parse env ints with helper; `maxRooms = parsed > 0 ? parsed : 2`; `maxPlayers = Math.max(MIN_PLAYERS, parsed > 0 ? parsed : 10)`.
- `types.ts`: define all shared types above; `codenamesActionSchema` is a Zod discriminated union matching `CodenamesAction`; export `CodenamesError`.
- `words.ts`: curated >=300 unique lowercase ASCII nouns/words, one per line/entry.
- `engine.ts`: implement random draws with Fisher-Yates using supplied `random` (default `Math.random`), server-side only; `drawMap` assigns starting team color counts then shuffles; `redrawWord` chooses a code word not in current word list and preserves other positions; clue word validation regex `/^\S+$/` + integer 1–9 + case-insensitive non-board-word check; reveal resolution per traditional rules; randomize shuffle + balance + spymaster retention (sort by `joinedAt` asc then `userId` to keep earliest).

- [ ] **Step 5: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-config.test.ts tests/codenames-engine.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json pnpm-lock.yaml lib/codenames tests/codenames-config.test.ts tests/codenames-engine.test.ts
git commit -m "add Codenames engine and configuration"
```

---

### Task 2: Postgres schema, migration, and room state store

**Files:**
- Create: `db/codenames-schema.ts`
- Modify: `db/schema.ts`
- Create: `lib/codenames/store.ts`
- Generate: `drizzle/0004_*.sql` + meta snapshot/journal
- Test: `tests/codenames-schema.test.ts`
- Test: `tests/codenames-store.test.ts`

**Interfaces:**
- Consumes: `user` table from `@/db/schema`, `getDb` from `@/db`, `getCodenamesConfig`, `FullRoomState`, `RoomSummary`, `Team`, `CardColor`, `CodenamesError`, `randomizeTeams`, `drawWords`, `drawMap`, `redrawWord`.
- Produces:
  - Drizzle tables exported from `@/db/schema`: `codenamesRooms`, `codenamesRoomMembers`, `codenamesGames`, `codenamesCards`, `codenamesAgreements`, `codenamesClues`.
  - `toRoomSummary(row: { id: string; status: string; createdAt: Date; playerCount: number }): RoomSummary`
  - `listRooms(): Promise<RoomSummary[]>`
  - `getRoomForUser(userId: string): Promise<{ roomId: string; status: RoomStatus } | null>`
  - `createRoom(userId: string): Promise<string>`
  - `joinRoom(roomId: string, userId: string, team?: Team): Promise<void>` — restores a reserved spymaster membership (`leftAt` cleared) or adds a new member
  - `leaveRoom(roomId: string, userId: string): Promise<{ closed: boolean; reserved?: boolean }>` — guessers leave by deleting membership; a playing spymaster leaving sets `leftAt` (seat reserved, membership kept) unless they are the last active member, in which case the room closes; any time no active member remains (`leftAt` null) the room closes
  - `loadRoomState(roomId: string): Promise<FullRoomState | null>`
  - `withRoomTransition<T>(roomId: string, transition: (state: FullRoomState) => FullRoomState): Promise<FullRoomState>` — Postgres transaction locking room row with `SELECT ... FOR UPDATE`, loading state, calling transition, persisting room/members/game/cards/agreements, returning updated state; throws `CodenamesError("NOT_FOUND")` if missing.
  - `getRoomMembership(roomId: string, userId: string): Promise<{ userId: string; team: Team | null; isSpymaster: boolean; isReady: boolean } | null>`

- [ ] **Step 1: Write failing schema/store tests**

`tests/codenames-schema.test.ts`:
- Assert all table column names: rooms (`id,status,version,createdAt,updatedAt`), room members (`roomId,userId,team,isSpymaster,isReady,joinedAt,leftAt`), games (`id,roomId,status,roundNumber,startingTeam,activeTeam,clueWord,clueNumber,guessesUsed,selectedPosition,winnerTeam,version,createdAt,startedAt,finishedAt`), cards (`gameId,position,word,color,revealed`), agreements (`gameId,userId,position,createdAt`), clues (`id,gameId,team,word,number,createdAt`).
- Assert `codenamesCards.word` and `.color` are nullable and `codenamesRoomMembers` has `isReady`.

`tests/codenames-store.test.ts`:
- `toRoomSummary` maps status/playerCount/createdAt ISO and clamps player count.
- Pure helper/invariant tests where possible (e.g. room summary mapping). DB operations are covered by route/action/service tests with mocks and manual local migration check.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-schema.test.ts tests/codenames-store.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement schema and store**

- `db/codenames-schema.ts` tables exactly as design (UUID pk/defaultRandom, text status/team/color, timestamps with timezone, FKs to users/rooms/games with cascade, PKs/uniques/indexes, `version` on rooms and games, nullable card word/color, `isReady` and nullable `leftAt` on room members, `(roomId, roundNumber)` unique on games, `(roomId,userId)` PK members, `(gameId,position)` PK cards, `(gameId,userId)` PK agreements, index on `roomMembers.userId` and `games.roomId`). Re-export from `db/schema.ts`; generate migration with `pnpm db:generate` (expect `0004_*.sql`).
- `lib/codenames/store.ts`:
  - `listRooms`: count members per room, order `createdAt` asc; map summary.
  - `getRoomForUser`: join membership/rooms; one active room per user; return latest room.
  - `createRoom`: transaction check active room count `< maxRooms`, user has no membership, insert room (`status:"waiting"`, `version:1`), insert game round 1 (`status:"waiting"`, `version:1`), insert 25 cards with `word:null,color:null,revealed:false`, insert member `team:null,isSpymaster:false,isReady:false`; throw `CONFLICT` when at capacity/already in room.
  - `joinRoom`: transaction lock room row; if user already has a membership row for this room with `leftAt` set (reserved spymaster), clear `leftAt` and keep team/isSpymaster; otherwise verify room exists, user not in another room, member count `< maxPlayers`; if room `playing` require `team` red/blue and insert as guesser; if waiting/finished insert unassigned (`team:null`, `isSpymaster:false`); increment room version; throw `NOT_FOUND`/`CONFLICT`/`BAD_REQUEST`.
  - `leaveRoom`: transaction lock; verify member; delete their agreements for current game. If room is `playing` and member is spymaster and other active members remain: set `leftAt=now` (reserved seat), keep membership; if no active (`leftAt:null`) members remain, delete room (cascade); else increment version; return `{ closed, reserved }`.
  - `loadRoomState`: select room, members joined with users (name, nickname), latest game + cards + agreements ordered by position; map to `FullRoomState` with ISO dates and `players` `{ userId, name, nickname, team, isSpymaster, isReady, joinedAt, hasLeft: leftAt !== null }`.
  - `withRoomTransition`: `getDb().transaction(async (tx) => { await tx.execute(sql`SELECT id FROM codenames_rooms WHERE id = ${roomId} FOR UPDATE`); load state via tx; if null throw NOT_FOUND; next=transition(state); validate next.room.id==roomId; persist room status/version/updatedAt, game fields/version, upsert/update 25 cards, delete+insert agreements, update members team/isSpymaster/isReady; return next; })`.
  - `getRoomMembership`: select member row by room/user.

- [ ] **Step 4: Generate/apply migration locally and run tests**

Run: `pnpm db:generate && pnpm db:migrate && pnpm test -- tests/codenames-schema.test.ts tests/codenames-store.test.ts`
Expected: migration `0004` created/applied; tests PASS. (If local DB has pre-existing migration mismatch, report it; tests must not depend on live DB.)

- [ ] **Step 5: Commit**

```bash
git add db/codenames-schema.ts db/schema.ts drizzle lib/codenames/store.ts tests/codenames-schema.test.ts tests/codenames-store.test.ts
git commit -m "add Codenames schema and room store"
```

---

### Task 3: Pure room action transitions

**Files:**
- Create: `lib/codenames/transitions.ts`
- Test: `tests/codenames-transitions.test.ts`

**Interfaces:**
- Consumes: `FullRoomState`, `CodenamesAction`, `CodenamesError`, `Team`, `engine` helpers (`drawWords`, `drawMap`, `redrawWord`, `isValidClue`, `resolveReveal`, `randomizeTeams`, `otherTeam`), config.
- Produces:
  - `type TransitionContext = { onlineUserIds: ReadonlySet<string>; random?: () => number }`
  - `applyRoomAction(state: FullRoomState, actor: { userId: string }, action: CodenamesAction, context: TransitionContext): FullRoomState`
  - Returns new immutable state (deep copies changed arrays/objects) with `room.version` and `game.version` incremented on every accepted action; throws `CodenamesError` with codes `FORBIDDEN`/`BAD_REQUEST`/`CONFLICT` on invalid actions.

- [ ] **Step 1: Write failing transition tests**

Create `tests/codenames-transitions.test.ts` with a fixture builder `makeState(...)` and deterministic `random`:
- `select_team`: waiting member picks red/blue; switching team clears `isSpymaster`; blocked during playing; invalid team rejected; resets both `isReady`.
- `toggle_spymaster`: waiting member enables only with team and no other spymaster on that team; second spymaster rejected; disables own; resets readiness.
- `randomize_teams`: waiting room members shuffled balanced; spymaster flags retained/conflicts cleared; resets readiness.
- `draw_words`/`draw_map`/`redraw_word`: only spymasters in waiting; fills 25 words/all color map/one word; resets both ready; rejects non-spymaster/playing/invalid position.
- `set_ready`: only spymaster; ready=true requires roster valid (one spymaster + >=1 guesser each team, 4+ players), 25 words, 25 colors; both ready valid → `playing`, `activeTeam=startingTeam`, startedAt set; ready=false clears. Roster/board invalidation resets both ready (test via `select_team`, `toggle_spymaster`, `randomize_teams`, draw actions).
- `submit_clue`: only active team spymaster during playing with no existing clue; validates via `isValidClue`; stores clue, zeros guessesUsed/selection, clears agreements.
- `select_card`: only active team guesser during playing with clue; unrevealed card; sets selectedPosition and clears agreements; changing selection clears prior agreements; spymaster/other team rejected.
- `agree`: only active team guesser with clue+selection; records agreement; idempotent duplicate; spymaster/other team rejected.
- `reveal`: only active team spymaster; requires selection, at least one online active-team guesser, and all online active-team guessers have agreement for selection; rejects when a connected guesser has not agreed or none online; own card continues or ends at limit; own last agent finishes game with winner; other/neutral switches turn; assassin finishes with opposing winner; clears selection/agreements; updates room status/winner.
- `finish_turn`: active spymaster after clue clears clue/selection/agreements/guessesUsed and switches activeTeam; rejected without clue/no spymaster/wrong team.
- `play_again`: only finished game and room member; creates/reset waiting game with roundNumber+1, 25 null cards, resets ready states, keeps members/team/spymaster, increments versions; old game state not mutated beyond room pointer? (fixture single game replaced in state, room status waiting).
- Spymaster leaving/disconnect reserve: `applyRoomAction` has no claim-spymaster action; test that if spymaster is offline/absent from online set, non-spymaster actions remain forbidden and no action can change spymaster during playing (existing spymaster membership preserved).

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-transitions.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement transitions**

Implement a shared helper `requireRoomPlayer`, `requireSpymaster`, `resetReady`, `resetTurnState`, `nextVersion`; validate room/game statuses; never mutate input state; server-side random draws via context.random; when any roster/team/spymaster/board mutation happens reset all `isReady=false`; for `reveal`, compute connected active-team guessers = players with team activeTeam, `!isSpymaster`, userId in `context.onlineUserIds`; require >0 and every one has agreement for current selectedPosition; compute `ownAgentsRemainingBeforeReveal` from unrevealed cards of activeTeam; call `resolveReveal` and update card/game/room accordingly. On `submit_clue` store clue; on `select_card` clear agreements list; `agree` only if selectedPosition matches. `play_again` keeps prior member rows and resets readiness.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-transitions.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/codenames/transitions.ts tests/codenames-transitions.test.ts
git commit -m "add pure Codenames action transitions"
```

---

### Task 4: Role-filtered snapshot projections

**Files:**
- Create: `lib/codenames/projection.ts`
- Test: `tests/codenames-projection.test.ts`

**Interfaces:**
- Consumes: `FullRoomState`, `RoomSnapshot`, `Team`, `Viewer`, `CardColor`.
- Produces:
  - `buildRoomSnapshot(state: FullRoomState, viewer: { userId: string; onlineUserIds: ReadonlySet<string> }): RoomSnapshot` — computes viewer membership from state (`team`, `isSpymaster`, `isReady`), throws `CodenamesError("FORBIDDEN")` if viewer is not a member.
  - `canReveal(state: FullRoomState, onlineUserIds: ReadonlySet<string>): boolean` (helper exported for tests/UI; true only playing/clue/selection/all online active guessers agreed/>0 online guessers).
  - `displayName(player: { nickname: string | null; name: string }): string` (`nickname?.trim() || name`).

- [ ] **Step 1: Write failing projection tests**

`tests/codenames-projection.test.ts`:
- Fixture game playing with hidden cards of all colors, revealed own card, selected card, agreements; viewer is red guesser: `map === null`; unrevealed cards have `color: null`; revealed cards retain color; word visible; `cards` length 25; `onlineUserIds`/agreed ids/self info included; `canReveal` false unless all online red guessers (excluding spymaster) agreed and at least one online; reserved/left players (`hasLeft`) remain listed in players but are not online.
- Viewer is red spymaster: `map` equals full 25 colors; every card `color` present; `you.isSpymaster` true; `canReveal` true when conditions met.
- Viewer is blue team/guesser or other team: no hidden colors/map; `activeTeam`/clue visible; own team info correct.
- Waiting: spymaster sees map/colors (if drawn) and words/nulls; guesser sees null map/unrevealed colors; ready flags visible for both spymasters.
- Finished: all viewers see full `map` and all card colors; winner preserved.
- Non-member viewer throws `CodenamesError("FORBIDDEN")`.
- `displayName` prefers trimmed nickname then name.

- [ ] **Step 2: Run test and verify it fails**

Run: `pnpm test -- tests/codenames-projection.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement projection**

Build snapshot fields; compute `isSpymaster`/team from membership; reveal colors only if `viewerIsSpymaster` OR `state.room.status === "finished"` OR `card.revealed`; `map` only if spymaster or finished; never include hidden card colors elsewhere; players include `isSelf`, `isReady`, `online`, `hasLeft`, `displayName`; `you.agreed` from agreements for current game selectedPosition; game `agreedUserIds` only current game agreements; `canReveal` helper same rule as transitions (connected active guessers >0 and all agreed). Strip internal fields (password/etc none).

- [ ] **Step 4: Run test and verify it passes**

Run: `pnpm test -- tests/codenames-projection.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/codenames/projection.ts tests/codenames-projection.test.ts
git commit -m "add role-filtered Codenames projections"
```

---

### Task 5: Redis presence, pub/sub, action service, and WS hub

**Files:**
- Create: `lib/codenames/redis.ts`
- Create: `lib/codenames/presence.ts`
- Create: `lib/codenames/realtime.ts`
- Create: `lib/codenames/actions.ts`
- Create: `lib/codenames/ws-hub.ts`
- Test: `tests/codenames-realtime.test.ts`
- Test: `tests/codenames-actions.test.ts`
- Test: `tests/codenames-ws-hub.test.ts`

**Interfaces:**
- Consumes: `ioredis`, `getDb`/store (`withRoomTransition`, `loadRoomState`, `getRoomMembership`, `createRoom`, `joinRoom`, `leaveRoom`, `listRooms`, `getRoomForUser`), `applyRoomAction`, `buildRoomSnapshot`, `getCodenamesConfig`, `CodenamesError`, `codenamesActionSchema`, `FullRoomState`, `RoomSnapshot`.
- Produces:
  - `getRedis(): Redis` lazy singleton from `process.env.REDIS_URL` (no env read at import; throws clear error when missing)
  - `registerConnection(roomId, userId, connectionId): Promise<void>`, `touchConnection(roomId, connectionId): Promise<void>`, `unregisterConnection(roomId, connectionId): Promise<void>`, `getOnlineUserIds(roomId): Promise<Set<string>>` (Redis sorted set/hash presence with stale TTL pruning)
  - `publishRoomChanged(roomId: string, version: number): Promise<void>`
  - `subscribeToRoom(roomId: string, listener: (event: { roomId: string; version: number }) => void): () => void` (one lazy shared psubscribe subscriber per instance, ref-counted by room listeners; returns unsubscribe; reconnect/error handling; no-op/fallback if Redis unavailable? must throw or log gracefully)
  - `performRoomAction(actor: SessionUser, roomId: string, action: CodenamesAction): Promise<FullRoomState>` — rejects guest/unauthorized? actor already member/admin by route; gets online user IDs from presence; `withRoomTransition(roomId, state => applyRoomAction(state, actor, action, { onlineUserIds }))`; publishes `roomId/version`; returns updated state. Export `getRoomSnapshotForUser(userId: string, roomId: string): Promise<RoomSnapshot | null>` loading state + membership + online + projection.
  - `createCodenamesRoom(userId)`, `joinCodenamesRoom(roomId,userId,team?)`, `leaveCodenamesRoom(roomId,userId)` wrapped service functions that call store and publish room changes when applicable; expose `getRoomForUser`, `listRooms`.
  - `attachSocket(ws: WebSocketLike, user: SessionUser, roomId: string): Promise<void>` / `detachSocket(ws): Promise<void>` / `handleSocketMessage(ws, raw): Promise<void>` in ws-hub; local socket registry, presence registration, per-room subscription, broadcast snapshot role-filtered per socket, error frames `{type:"error", code, message}`, periodic heartbeat. `WebSocketLike` minimal interface (`send`, `close`, `on`, `readyState`) so tests use fake sockets.

- [ ] **Step 1: Write failing tests**

`tests/codenames-realtime.test.ts` (mock `ioredis` with fake Redis/subscriber):
- `getRedis` reads `REDIS_URL`, caches singleton; missing env throws on call (import does not throw).
- presence register/touch/unregister/getOnlineUserIds uses sorted set/hash keys scoped by room and returns distinct user IDs; stale connections pruned by TTL.
- `publishRoomChanged` publishes JSON `{ roomId, version }` to `codenames:room:{roomId}`; `subscribeToRoom` subscribes once per instance/channel, invokes listener on message, and unsubscribes/cleans up when last listener removed.

`tests/codenames-actions.test.ts` (mock `@/lib/codenames/store`, `presence`, `realtime`):
- `performRoomAction` gets online set, calls `withRoomTransition` with previous state, applies transition (mock transition throw/provide state), calls `publishRoomChanged(roomId,next.room.version)`, returns next; error from store/transition propagates without publish.
- `getRoomSnapshotForUser` returns null when missing/non-member, otherwise projection with online users.
- `create/join/leave` wrappers call store and publish version/room change/closed appropriately.

`tests/codenames-ws-hub.test.ts` (fake ws sockets, mock store/presence/realtime/actions/projection):
- Attaching socket registers presence, subscribes room, sends initial `{type:"state",snapshot}`; two sockets with different roles receive role-filtered snapshots on broadcast (guesser has no hidden colors/map, spymaster does).
- Action message validates schema, calls `performRoomAction`, publishes event; invalid JSON/action sends `{type:"error"}` without calling service.
- Detach unregisters presence/subscription, broadcasts presence change, closes cleanly.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-realtime.test.ts tests/codenames-actions.test.ts tests/codenames-ws-hub.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement realtime/actions/hub**

- `redis.ts`: lazy `Redis` from `ioredis`; `export type RedisClient = Redis`; no import-time connect; subscribe uses `duplicate()` per shared instance or `psubscribe("codenames:room:*")`; handle message parse/room dispatch; ref-count listeners; clean up `quit` when no listeners; log errors.
- `presence.ts`: keys `codenames:presence:{roomId}` ZSET connectionId -> now and `codenames:presence:{roomId}:meta` HASH connectionId -> userId; TTL 30s; register/touch/unregister/prune; `getOnlineUserIds` distinct users from fresh connections.
- `actions.ts`: use store functions; catch/rethrow CodenamesError; publish after successful transaction only; `getRoomSnapshotForUser` loads state, finds viewer membership, online users, projection; `create/join/leave` wrappers publish when room remains and return results. `join`/`leave` routes need snapshots/room state; return IDs/results as needed.
- `ws-hub.ts`: global-ish registry maps roomId -> Set<SocketEntry>, ws -> entry; attach sends snapshot after `registerConnection`; subscribeToRoom triggers `broadcastRoom(roomId)` loading state once and sending per-socket snapshot; heartbeat interval per hub/instance (10s) touching connections and pruning presence; action messages parse Zod, call `performRoomAction`; catch errors -> error frame; on close detach + broadcast remaining; ensure no unhandled async rejections.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-realtime.test.ts tests/codenames-actions.test.ts tests/codenames-ws-hub.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/codenames/redis.ts lib/codenames/presence.ts lib/codenames/realtime.ts lib/codenames/actions.ts lib/codenames/ws-hub.ts tests/codenames-realtime.test.ts tests/codenames-actions.test.ts tests/codenames-ws-hub.test.ts
git commit -m "add Codenames realtime presence, actions, and socket hub"
```

---

### Task 6: Authenticated WebSocket route and client socket hook

**Files:**
- Create: `app/api/codenames/ws/route.ts`
- Create: `app/games/codenames/[roomId]/use-codenames-socket.ts`
- Test: `tests/codenames-ws-route.test.ts`
- Test: `tests/use-codenames-socket.test.tsx`

**Interfaces:**
- Consumes: `@vercel/functions` `upgradeWebSocket`, `@vercel/functions` `WebSocketData`/`ws` types; `connection`; `getRequestUser`; `getRoomMembership`; `attachSocket`/`detachSocket`/`handleSocketMessage`; `RoomSnapshot`, `CodenamesAction`.
- Produces:
  - `GET /api/codenames/ws?roomId=...` — response 401 signed out, 403 guest, 400 missing/invalid roomId, 403 non-member; on success `upgradeWebSocket` with authenticated user/room closure attaching hub handlers.
  - `useCodenamesSocket(roomId: string, initialSnapshot: RoomSnapshot): { snapshot: RoomSnapshot; status: "connecting"|"open"|"reconnecting"|"closed"; sendAction: (action: CodenamesAction) => boolean; error: string | null }`

- [ ] **Step 1: Write failing tests**

`tests/codenames-ws-route.test.ts` (mock `next/server` connection, `@/lib/authz` getRequestUser, `@/lib/codenames/store` getRoomMembership, `@vercel/functions` upgradeWebSocket, `@/lib/codenames/ws-hub`):
- Missing session → 401; guest → 403; missing `roomId` → 400; non-member → 403; valid member/admin → upgradeWebSocket called and its callback registers socket with user/room via hub; verifies connection() called before upgrade.

`tests/use-codenames-socket.test.tsx` (jsdom, mock global WebSocket class):
- Opens `ws(s)://<host>/api/codenames/ws?roomId=...`; initial snapshot returned; `state` message updates snapshot; `error` message sets error; `sendAction` sends `{type:"action", action}` when open and returns true, false when not open; close triggers reconnect with backoff and calls latest snapshot/state; unmount closes socket and clears reconnect timer.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-ws-route.test.ts tests/use-codenames-socket.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement route and hook**

- `route.ts`: `await connection()`; authenticate via `getRequestUser(request)`; require role member/admin; parse `roomId` query; verify membership via `getRoomMembership(roomId,user.id)`; `return upgradeWebSocket((ws) => { void attachSocket(ws, user, roomId); ws.on("message", data => void handleSocketMessage(ws, data.toString())); ws.on("close", () => void detachSocket(ws)); ws.on("error", () => void detachSocket(ws)); }, { maxPayload: 16 * 1024 })`. Ensure no await between upgrade callback and registering listeners; attachSocket handles async internals safely (as template pattern).
- `use-codenames-socket.ts`: client hook with reconnect backoff (1s..30s), message parse, action send; use `window.location` protocol/host; cleanup.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-ws-route.test.ts tests/use-codenames-socket.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/api/codenames/ws/route.ts" "app/games/codenames/[roomId]/use-codenames-socket.ts" tests/codenames-ws-route.test.ts tests/use-codenames-socket.test.tsx
git commit -m "add Codenames WebSocket route and socket hook"
```

---

### Task 7: Lobby and room REST API routes

**Files:**
- Create: `app/api/codenames/rooms/route.ts`
- Create: `app/api/codenames/rooms/[id]/route.ts`
- Create: `app/api/codenames/rooms/[id]/join/route.ts`
- Create: `app/api/codenames/rooms/[id]/leave/route.ts`
- Test: `tests/codenames-rooms-routes.test.ts`

**Interfaces:**
- Consumes: `connection`, `getRequestUser`, service wrappers (`listRooms`, `getRoomForUser`, `createCodenamesRoom`, `joinCodenamesRoom`, `leaveCodenamesRoom`, `getRoomSnapshotForUser`), `CodenamesError`, `Team`.
- Produces:
  - `GET /api/codenames/rooms` — member/admin only; 200 `{ rooms: RoomSummary[], currentRoomId: string | null }`
  - `POST /api/codenames/rooms` — auth member; 201 `{ roomId }`; 409 on max rooms/already in room
  - `GET /api/codenames/rooms/[id]` — auth member; 404 if room missing/non-member; 200 `{ snapshot: RoomSnapshot }`
  - `POST /api/codenames/rooms/[id]/join` — body optional `{ team?: "red" | "blue" }`; auth member; 200 `{ snapshot }` or `{ ok: true }`; 400 when playing without valid team; 409 full; 403 forbidden; 404 missing
  - `POST /api/codenames/rooms/[id]/leave` — auth member; 200 `{ closed: boolean }`; 403 non-member; 404 missing

- [ ] **Step 1: Write failing route tests**

`tests/codenames-rooms-routes.test.ts` mock `next/server` connection, `@/lib/authz` getRequestUser, `@/lib/codenames/actions`/store:
- Unauthenticated 401, guest 403, member/admin success; GET rooms returns summaries/currentRoomId; POST create returns 201 and propagates 409/400; GET room returns snapshot or 404; join propagates body/team validation and CodenamesError statuses; leave returns closed and handles errors; all verify `connection()` called.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-rooms-routes.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement routes**

Shared `getGamesUser(request)` guard returning 401/403; each route `await connection()`; parse JSON defensively (400 invalid); `await params` for `[id]`; map `CodenamesError` code to status (`BAD_REQUEST` 400, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409); catch unexpected errors 500 generic message.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-rooms-routes.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/api/codenames/rooms tests/codenames-rooms-routes.test.ts
git commit -m "add Codenames room REST routes"
```

---

### Task 8: Games lobby page and header navigation

**Files:**
- Create: `app/games/page.tsx`
- Create: `app/games/lobby-client.tsx`
- Modify: `app/app-header.tsx`
- Modify: `app/header-menu.tsx`
- Test: `tests/games-lobby.test.tsx`
- Modify: `tests/app-header.test.tsx`, `tests/header-menu.test.tsx`

**Interfaces:**
- Consumes: `connection`, `requireMember`, `AppHeader`, room REST APIs, `RoomSummary`, `useRouter`.
- Produces:
  - `LobbyClient(): JSX.Element` — loads `GET /api/codenames/rooms`, shows room cards (status, players/max, capacity), Create room button, Join button; if current user has room shows link to it; joining a `playing` room opens red/blue team picker before POST join (`{team}`), waiting/finished join posts `{}`; errors shown; on success navigates `/games/codenames/[id]`.
  - `GamesPage` — `instant = false; await connection(); const user = await requireMember();` renders `AppHeader user` + heading + `<LobbyClient />`.
  - Header/HeaderMenu Games link enabled to `/games` (active style optional) replacing "Soon".

- [ ] **Step 1: Write failing tests**

`tests/games-lobby.test.tsx` (jsdom, stub fetch, mock next/navigation):
- Loads rooms and renders room list/capacity/status; create room posts `POST /api/codenames/rooms` and navigates to room; join waiting posts join and navigates; join playing shows team buttons and posts chosen team; shows current room link/Rejoin; error alert on failed fetch/actions.
Update `tests/app-header.test.tsx`: Games is a link to `/games` for members/admins (no longer disabled text).
Update `tests/header-menu.test.tsx`: Games option links/navigates to `/games` instead of disabled Soon.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/games-lobby.test.tsx tests/app-header.test.tsx tests/header-menu.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement lobby and nav**

- `app/games/page.tsx`: async server guard with `connection` + `requireMember`; themed page (`AppHeader`, glow, max width) with heading "Games" and Codenames lobby.
- `app/games/lobby-client.tsx`: fetch on mount, create/join with loading/error, team picker for playing rooms (red/blue), `router.push`.
- `app/app-header.tsx`: replace Games `Soon` span with `<Link href="/games">Games</Link>` (same styling as Gallery/other links).
- `app/header-menu.tsx`: option value `/games` label `Games` enabled, handleChange push `/games`, current label detection for `/games`; update tests.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/games-lobby.test.tsx tests/app-header.test.tsx tests/header-menu.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/games app/app-header.tsx app/header-menu.tsx tests/games-lobby.test.tsx tests/app-header.test.tsx tests/header-menu.test.tsx
git commit -m "add Codenames lobby and games navigation"
```

---

### Task 9: Room screen UI (waiting, playing, finished)

**Files:**
- Create: `app/games/codenames/[roomId]/page.tsx`
- Create: `app/games/codenames/[roomId]/codenames-room-client.tsx`
- Create: `app/games/codenames/[roomId]/waiting-view.tsx`
- Create: `app/games/codenames/[roomId]/playing-view.tsx`
- Create: `app/games/codenames/[roomId]/finished-view.tsx`
- Test: `tests/codenames-room-ui.test.tsx`

**Interfaces:**
- Consumes: `connection`, `requireMember`, `getRoomSnapshotForUser`, `useCodenamesSocket`, `RoomSnapshot`, `CodenamesAction`.
- Produces:
  - `RoomPage({ params }: { params: Promise<{ roomId: string }> })` — `instant=false; await connection(); requireMember(); const snapshot = await getRoomSnapshotForUser(user.id, roomId); if (!snapshot) redirect("/games");` render `AppHeader` + `<CodenamesRoomClient roomId={roomId} initialSnapshot={snapshot} />`.
  - `CodenamesRoomClient({ roomId, initialSnapshot })` — hook + header/back link/leave; renders `WaitingView`, `PlayingView`, or `FinishedView`; `onAction` sends via hook; displays connection status/error.
  - `WaitingView`: red/blue halves, player display names, self team pick buttons, Spymaster toggle, Randomize teams, Leave room; spymaster board editor (5x5 words/map colors, Draw words, Draw map, per-card redraw, Ready toggle), both spymaster ready indicators; non-spymaster sees word grid without hidden map colors. Disabled controls according to snapshot/status/role; actions map to `select_team`, `toggle_spymaster`, `randomize_teams`, `draw_words`, `draw_map`, `redraw_word`, `set_ready`, `play_again`.
  - `PlayingView`: active team/clue/guesses status; 5x5 board; spymaster sees map colors, clue form (word + number 1-9) when no clue, Reveal disabled unless `snapshot.game.canReveal`, Finish turn after clue; guessers see words only (unrevealed no color), selectable unrevealed cards (`select_card`), Agree button when selected (`agree`), other team waiting; Leave room. Revealed cards show color; selected card highlighted; agreed players indicator.
  - `FinishedView`: winner banner, full revealed colored board, Play again (`play_again`), Leave room.
  - All action buttons use `aria-label`/text for tests; themed with existing tokens/fonts.

- [ ] **Step 1: Write failing UI tests**

`tests/codenames-room-ui.test.tsx` (jsdom, mock socket hook):
- Waiting member view: displays red/blue halves, names/nicknames; clicking team button sends `{type:"select_team",team}`; spymaster toggle disabled if occupied/ sends toggle; randomize sends action; leave calls leave API/navigates `/games`; spymaster sees Draw words/Draw map/redraw/Ready and map color styling; guesser does not see map colors; ready resets reflected by snapshot.
- Playing spymaster view: sees map/colors; enters clue word+number and submits `{type:"submit_clue",...}`; after clue shows Finish turn and Reveal; Reveal disabled unless `canReveal`; clicking sends `{type:"reveal"}`; Finish sends `{type:"finish_turn"}`; wrong team sees no active controls.
- Playing guesser view: sees words but no hidden color/map; clicking unrevealed card sends `{type:"select_card",position}`; Agree button sends `{type:"agree"}` and disabled after agreed; spymaster cannot select; revealed color visible.
- Finished view: winner shown, all colors visible, Play again sends action; leave works.
- Socket status/error shown; page guard test maybe mock `getRoomSnapshotForUser`/redirect for signed-out/member? Add `RoomPage` redirect when snapshot null via mocked modules if practical.

- [ ] **Step 2: Run tests and verify they fail**

Run: `pnpm test -- tests/codenames-room-ui.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement room page and views**

- Page server guard + redirect; client shell uses hook, passes snapshot/action callback/leave.
- Waiting view layout two halves (grid `sm:grid-cols-2`), team accent red/blue via color styles; player list; controls; board editor 5x5 grid showing words or placeholders and map colors only if `snapshot.game?.map` or card colors present; drawing buttons call actions; Ready disabled unless spymaster.
- Playing view board 5x5; color mapping CSS classes per red/blue/neutral/black/revealed; hidden guesser cards no color class; use `snapshot.you.isSpymaster`, `snapshot.you.team === activeTeam`, etc. Clue form local state, number `<select>` 1..9; disable when clue exists; spymaster controls only active team; guesser controls only active team; other team shows status.
- Finished view full colors, winner text, Play again; leave button POST `/api/codenames/rooms/${roomId}/leave` then router.push("/games") + refresh.

- [ ] **Step 4: Run tests and verify they pass**

Run: `pnpm test -- tests/codenames-room-ui.test.tsx && pnpm typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add "app/games/codenames/[roomId]" tests/codenames-room-ui.test.tsx
git commit -m "add Codenames room UI"
```

---

### Task 10: Environment, local Redis/WS docs, and full verification

**Files:**
- Modify: `.env.example`
- Modify: `docker-compose.yml`
- Modify: `README.md`
- Maybe modify `package.json` scripts/docs only if needed
- Verify: full suite/build

**Interfaces:**
- Consumes: all prior tasks.
- Produces: documented config `REDIS_URL`, `CODENAMES_MAX_ROOMS`, `CODENAMES_MAX_PLAYERS`; local Redis service; Vercel Redis/WebSocket setup; local `vercel dev` instructions.

- [ ] **Step 1: Update env/compose/README**

- `.env.example` add:
  ```env
  # Redis Cloud via Vercel Marketplace (local: redis://localhost:6379)
  REDIS_URL=redis://localhost:6379
  CODENAMES_MAX_ROOMS=2
  CODENAMES_MAX_PLAYERS=10
  ```
- `docker-compose.yml`: add `redis` service (`image: redis:7-alpine`, port `6379:6379`, named volume optional `redis_data`) alongside postgres/pgadmin.
- `README.md`: add Codenames section documenting gameplay/rules/roles/routes, env vars, **Vercel Marketplace Redis Cloud** connection (`REDIS_URL` added to project), enabling Fluid Compute / WebSocket support, local Redis `docker compose up -d redis`, local WebSocket dev with `vercel dev` (CLI >=54.14.2) rather than `next dev`, deployment env in Vercel/GitHub Actions, migration `pnpm db:migrate`, and manual multi-browser verification checklist (two members on different teams, spymaster map hidden from guesser, drawing/reset ready, clue/agree/reveal, refresh/reconnect, mid-game join, leave/last-member close).

- [ ] **Step 2: Full verification**

Run:
```bash
pnpm lint
pnpm test
pnpm typecheck
pnpm build
```
Expected: all pass (tests include engine/transitions/projections/actions/realtime/ws-hub/ws-route/REST/UI; build must not execute DB/Redis/WS at build time). Also simulate CI build without `.env.local` if feasible. Run `pnpm db:migrate` against local Postgres and confirm Codenames tables exist. Manual two-browser test with `vercel dev` + local Redis if credentials/time allow; otherwise document as owner follow-up.

- [ ] **Step 3: Commit**

```bash
git add .env.example docker-compose.yml README.md
git commit -m "document Codenames setup and verify build"
```

---

## Self-review notes

- Spec coverage: rooms/lobby/team picking/randomize (Tasks 2,3,7,8), board draw/ready invalidation (Tasks 1,3,9), clue/guess/agree/reveal/finish/win rules (Tasks 1,3,9), Postgres durable state/reconnect/mid-game join/leave/spymaster pause (Tasks 2,3,5,6,9), Redis pub/sub + Vercel WebSockets + per-role projections (Tasks 4,5,6), env/config/docs/verification (Task 10).
- Review Focus tests: #1 in Tasks 4/5/6/9; #2 in Tasks 3/5/6; #3 in Tasks 3/5; #4 in Tasks 3/5/8/9; #5 in Tasks 3/4/5/9.
- Type consistency: `FullRoomState`, `RoomSnapshot`, `CodenamesAction`, `CodenamesError`, store/service/projection/realtime interfaces are defined in Task 1–4 Interfaces blocks and consumed unchanged later; `performRoomAction`, `getRoomSnapshotForUser`, `attachSocket`/`handleSocketMessage`/`detachSocket` names match Tasks 5–6.
- Branch/workspace note: work stays on `feat/codenames` on top of merged `master`; manual Vercel Redis/Fluid and OAuth verification is owner-assisted.
