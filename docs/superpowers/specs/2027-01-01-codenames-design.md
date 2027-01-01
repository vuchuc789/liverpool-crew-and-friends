# Codenames Game Design

## Intent

Add a real-time Codenames game to Liverpool Crew & Friends for 4–10 logged-in
members/admins. Players join rooms, pick teams and spymasters, draw/redraw the
shared board until both spymasters are ready, then play a traditional Codenames
game with separate spymaster and guesser views. Game state is persisted in
Postgres so members can join, leave, refresh, or reconnect to an in-progress
game; Redis provides real-time fan-out across Vercel Function instances and
browsers connect over WebSockets.

Why: the crew already uses the site for memories; Codenames is the first game
milestone and gives friends a shared live activity. Storing durable state in
Postgres and using Redis for push updates keeps rooms recoverable and scalable
on Vercel.

## Goals

- Real-time Codenames for authenticated `member` and `admin` accounts only.
- Configurable room count (`CODENAMES_MAX_ROOMS`, default 2) and per-room
  player cap (`CODENAMES_MAX_PLAYERS`, default 10; minimum 4 players to start).
- Lobby where any member creates/joins a room; each user can be in only one
  active room at a time; rooms persist across server/function instances.
- Team picking screen with red/blue halves, team choice, one optional spymaster
  per team, and randomize teams (spymaster choices stay attached to players;
  conflicts cleared).
- Spymasters share one board; either can draw/redraw words (all 25 or a single
  word) and draw/redraw the map before start; last draw wins; any redraw resets
  both Ready states; both spymasters Ready starts the game.
- Traditional Codenames rules: 25 words, 9 starting-team agents, 8 other-team
  agents, 7 neutral, 1 assassin; random starting team; clue word + number 1–9;
  up to `number + 1` guesses; wrong-team/neutral ends turn; assassin loses;
  all own agents revealed wins.
- Team players (guessers) select one face-down card at a time and all connected
  team guessers must agree before the active spymaster can reveal; changing the
  selection resets agreements.
- Spymasters see the colored map, words, clue input, Finish turn, and Reveal
  controls; guessers see only words, current clue, selection/Agree, and
  revealed cards. Other team sees waiting state.
- Mid-game joiners can join as guessers and pick either team (not spymaster);
  existing guesser teams and spymaster seats lock once playing.
- Returning members recover their last room/team/spymaster selection; before
  start they can freely repick team/spymaster.
- Game state stored in Postgres (rooms, members, games, cards, clues,
  agreements); Redis used for pub/sub real-time fan-out.
- WebSockets via Vercel Functions (Fluid Compute) with reconnect/resync from
  Postgres; Redis Cloud via Vercel Marketplace (`REDIS_URL`).
- After a game ends, show winner/full board and allow returning the room to
  team picking for a rematch, keeping previous room selections but allowing
  repicks.

## Non-goals

- Other games (the lobby can later host them but this milestone is Codenames).
- Spectator mode, chat, voice, tournaments, stats/history UI, AI players.
- Custom word packs/languages (start with a server-side English word list).
- Multiple concurrent games inside one room.
- Persistent game history UI (old game rows may remain for audit but no screen).
- Offline play or native apps.

## Anti-goals

- Never send the colored map, unrevealed card colors, or assassin identity to
  guessers in API or WebSocket payloads.
- Never trust client-provided team, role, room membership, card color, or
  action authorization; validate every action server-side from the session and
  current Postgres state.
- Never rely on Redis or in-memory function state as the source of truth;
  Redis is only for real-time fan-out/invalidation.
- Never allow two spymasters on the same team, or a team change/spymaster
  change for locked participants during an active game.
- Never require a single function instance to own a room; any instance must
  serve any room and reconnects must work.

## Constraints

- Existing stack: Next.js 16.5.3 App Router, React 19.3.1, Tailwind CSS 4,
  TypeScript, Node 26, pnpm 12.31.0, Drizzle ORM + `pg`/Postgres (Neon in
  production, Docker locally), Better Auth database sessions, Vercel deploy via
  GitHub Actions.
- Only `member`/`admin` roles can access games; signed-out users redirect to
  `/login`, `guest` redirects to `/pending`; APIs return 401/403 similarly.
- Vercel Functions can serve WebSockets with Fluid Compute, but each connection
  stays on one instance and closes at the function maximum duration; clients
  must reconnect and reload from Postgres. Multiple instances need Redis
  pub/sub (or equivalent) to share events.
- Vercel Marketplace Redis (Redis Cloud) provides standard Redis protocol
  connection details via env (`REDIS_URL`); local tests may use a local Redis or
  mocked pub/sub.
- `cacheComponents: true` is enabled; auth-gated pages read session at request
  time (inside Suspense with `await connection()` or `export const instant =
  false` as existing pages do).
- Local WebSocket testing requires `vercel dev` (Vercel CLI >=54.14.2); plain
  `next dev` does not upgrade WebSocket connections.
- Env vars: `CODENAMES_MAX_ROOMS` (default 2), `CODENAMES_MAX_PLAYERS`
  (default 10; minimum 4 to start), `REDIS_URL` (Redis Cloud from Vercel
  Marketplace). Missing/invalid integer config falls back to defaults; values
  below the minimum are rejected/clamped consistently.

## Approaches considered

1. **Postgres state + Redis pub/sub + Vercel Functions WebSockets (chosen).**
   Postgres stores every durable room/game action; each action runs in a DB
   transaction with row locking/versioning, then publishes to Redis; every
   function instance subscribed to the room channel pushes role-filtered state
   events to its connected sockets. Clients reconnect from Postgres. Uses the
   Vercel Marketplace Redis Cloud instance the owner chose and real WebSockets.
2. **Upstash Realtime (HTTP/SSE over Redis Streams).** Clean serverless API and
   no WebSocket server handling, but requires Upstash Redis/Realtime rather
   than the chosen Redis Cloud marketplace instance and is HTTP/SSE rather than
   WebSockets. Rejected.
3. **Separate long-lived Node WebSocket server + Redis.** Full control and no
   function-duration limits, but adds another deployed service and ops burden
   now that Vercel Functions support WebSockets. Rejected.

## Design

### Routes and navigation

- `/games` — lobby (member/admin): list Codenames rooms (name/status/players/
  capacity), create room when under `CODENAMES_MAX_ROOMS`, join an open room,
  or return to/rejoin the user's current room. Shows a Codenames entry.
- `/games/codenames/[roomId]` — room screen:
  - **waiting** (team picking): red and blue halves with player names sorted by
    join time, team pick buttons, Spymaster toggle (locked if seat taken),
    Randomize teams button, leave room, and spymasters' board editor with
    Draw words / Draw map / redraw individual word / Ready. Both spymasters
    Ready starts the game.
  - **playing**: shared 5x5 word grid; team status panels; active turn/clue;
    red/blue styling per theme.
    - Spymaster view: colored map (red/blue/neutral/black), words, clue word +
      number form, Finish turn, Reveal guess controls when conditions are met.
    - Guesser view: words only (unrevealed colors hidden), current clue,
      select card / change selection, Agree button; revealed cards shown with
      their color.
    - Inactive team sees waiting state for current turn.
  - **finished**: winner banner, full revealed board/map, Play again button
    returning the room to `waiting` team picking with members/team/spymaster
    selections kept and editable.
- Header nav: Games link to `/games` for signed-in members/admins (replaces the
  current "Soon" placeholder when implemented).

### Room lifecycle and membership

- Any signed-in `member`/`admin` can create a room if active room count is
  below `CODENAMES_MAX_ROOMS`. Room creation also makes the creator a member
  (unassigned team initially, not spymaster).
- Joining a room:
  - Waiting: join as an unassigned player; pick a team/spymaster on the team
    picking screen.
  - Finished: join as an unassigned member on the finished board/winner view
    until someone clicks Play again; Play again returns the whole room to team
    picking.
  - Playing: join as a guesser and pick red or blue immediately (spymaster
    seats stay locked). New joiner's team membership is stored in Postgres and
    they can immediately select/agree.
- Each user can be a member of only one room at a time. Any player can leave
  the room/game at any time, including while playing; leaving removes a
  guesser's membership and clears that player's pending agreements (agreements
  are recalculated). If a spymaster leaves during play, it is handled like a
  disconnect: the game pauses, their spymaster seat remains reserved for them,
  and no one else can claim that seat; they can rejoin/reconnect to resume it.
  If the last member leaves a room (including if a spymaster's reserved seat
  is the only remaining membership and they explicitly leave the room), the
  room is closed/deleted regardless of state; active rooms count toward
  `CODENAMES_MAX_ROOMS`.
- Membership persists `roomId`, `team` (`red`/`blue`/null while waiting),
  `isSpymaster`, and `joinedAt`; returning users restore the last selection.
- Team rules:
  - At most one spymaster per team. Toggling spymaster on a team with an
    existing spymaster is blocked until that seat is freed.
  - Before start, players freely change team and toggle spymaster.
  - Once playing: existing guessers' teams lock and spymaster seats stay
    locked; if a spymaster leaves or disconnects, their seat remains reserved
    for them and no other player can claim it. New mid-game joiners pick a team
    as guessers.
  - Start requires each team to have exactly one spymaster and at least one
    guesser (minimum 4 players total, room capacity `CODENAMES_MAX_PLAYERS`).
- Randomize teams: shuffle all room players into red/blue teams with sizes
  differing by at most 1 while keeping each player's spymaster flag attached;
  if more than one spymaster lands on a team, keep the earliest-joined
  spymaster and clear extra spymaster flags. Every player's updated team/role
  is persisted and broadcast.
- Rematch/Play again: resets the current game to a new `waiting` game, keeps
  room members and their team/spymaster selections, clears ready state/board,
  and returns everyone to team picking; players can freely repick before start.

### Board drawing and start

- Board is shared between both spymasters. Word list is a curated server-side
  English list; draws happen server-side (random selection without duplicates)
  so clients cannot tamper or predict colors.
- Initial board has no words/map until spymasters draw:
  - **Draw words** replaces all 25 words.
  - **Draw map** randomly assigns colors: randomly choose starting team; that
    team gets 9 agents, other team 8, 7 neutral, 1 black assassin.
  - **Redraw one word** replaces a single unrevealed word (allowed before
    start).
- Either spymaster can redraw any number of times before start; the last draw
  is stored in Postgres and shown to connected clients. Any board/word/map
  redraw, team/spymaster change, player join/leave, or randomize resets both
  spymasters' Ready states to false; readiness only applies to the exact
  current board and roster.
- Both spymasters must click Ready (requires both have 25 words + a map and a
  valid roster); when both ready and team composition valid, the game
  transitions to `playing` immediately with the active team = starting team and
  all cards unrevealed.

### Turn and guessing flow

- Active team's spymaster submits a clue: one non-empty word (single word,
  trimmed) + integer 1–9; clue is stored on the game and broadcast. Clues that
  match an unrevealed board word (case-insensitive) are rejected.
- After a clue exists, active-team guessers may select one unrevealed card
  (position 0–24). Any active-team guesser can change the selection; changing
  the selection clears all agreements. Selection/agreements are stored in
  Postgres so refresh/reconnect resumes the same pending guess.
- Each connected active-team guesser (excluding the spymaster) clicks Agree;
  agreements are stored per user for the current selection. Disconnecting or
  leaving removes that user from the required agreement set until they
  reconnect (on reconnect they can agree). When all currently connected
  active-team guessers have agreed, the active spymaster's Reveal action is
  enabled. If there are zero connected guessers, Reveal stays disabled.
- Reveal validates the selection/agreement state server-side, marks the card
  revealed in Postgres, and applies traditional rules:
  - Correct own-team card: if all that team's agents are revealed → that team
    wins and game becomes `finished`; otherwise the team may guess again if
    guesses used `< clueNumber + 1`.
  - If guesses used reaches `clueNumber + 1`, the turn ends automatically
    (switch active team, clear clue/selection/agreements/guesses used).
  - Wrong-team or neutral card: turn ends immediately (switch active team,
    clear turn state).
  - Assassin card: active team loses immediately, opposing team wins, game
    becomes `finished`.
- Finish turn: active spymaster can end the turn at any time after submitting a
  clue (including before any reveal); clears clue/selection/agreements/guesses
  used and switches active team.
- All state transitions are validated inside a Postgres transaction with
  locking/versioning so concurrent tab actions cannot double-reveal or act out
  of turn. Clients receive only role-appropriate projections (guessers never
  receive hidden card colors or map).

### Data model (Postgres / Drizzle)

Add tables with a Drizzle migration:

- `codenames_rooms`: `id` uuid pk, `status` text (`waiting` | `playing` |
  `finished`), `currentGameId` (or current game relation), `createdAt`,
  `updatedAt`.
- `codenames_room_members`: `roomId` uuid FK, `userId` text FK users, `team`
  text nullable (`red` | `blue`), `isSpymaster` boolean default false,
  `joinedAt` timestamptz; primary key `(roomId, userId)`; enforce one active
  room per user in app logic (index on userId).
- `codenames_games`: `id` uuid pk, `roomId` FK, `status` (`waiting` |
  `playing` | `finished`), `roundNumber` int, `startingTeam` text nullable,
  `activeTeam` text nullable, `clueWord` text nullable, `clueNumber` int
  nullable, `guessesUsed` int default 0, `selectedPosition` int nullable,
  `winnerTeam` text nullable, `createdAt`, `startedAt`, `finishedAt`,
  `version` int default 0 for event ordering.
- `codenames_cards`: `(gameId, position)` pk, `word` text nullable (set by
  Draw words/redraw before start), `color` text nullable (`red` | `blue` |
  `neutral` | `black`, set by Draw map before start), `revealed` boolean
  default false; all 25 rows exist when a game is created, and start requires
  every row to have both word and color.
- `codenames_agreements`: `(gameId, userId)` pk, `position` int not null,
  `createdAt`; cleared on selection/turn changes.
- `codenames_clues`: `id` uuid pk, `gameId`, `team`, `word`, `number`,
  `createdAt` (turn/clue history; current clue is also cached on game row).
- Existing `users` table is used for nicknames/display names (`nickname ?? name`).

### Real-time architecture (WebSockets + Redis Cloud)

- **WebSocket endpoint:** `/api/codenames/ws` using Vercel Functions
  `upgradeWebSocket()` from `@vercel/functions` + `ws` with Fluid Compute and
  `await connection()` before upgrading. On upgrade/connect:
  - Authenticate via Better Auth session cookie from the upgrade HTTP request;
    require member/admin.
  - Validate `roomId` query/URL and membership from Postgres before upgrading.
  - Subscribe this function instance/connection to Redis room channel (or a
    shared per-instance subscriber) and send initial role-filtered snapshot.
  - Handle reconnect cleanly: client reconnects on close/timeout and reloads
    snapshot from Postgres; actions are version-checked.
- **Actions:** In-room actions (team pick, spymaster toggle, randomize, draw
  words/map/redraw word, ready, clue, select card, agree, reveal, finish turn,
  play again, leave) are sent over the WebSocket (or shared action service used
  by WS/REST) with server-side validation; each successful mutation writes
  Postgres in a transaction, increments room/game version, and publishes an
  event to Redis channel `codenames:room:{roomId}`.
- **Fan-out:** Every serverless instance subscribed to the room channel receives
  the internal event, computes a role-filtered state snapshot per local socket
  (spymaster vs guesser vs other team), and sends `state`/`event` messages.
  Redis messages carry internal state but clients never receive hidden colors
  unless they are a spymaster (or the game is finished).
- **Lobby/REST:** Creating/joining/leaving rooms and loading snapshots use
  authenticated Next route handlers (or server actions) reading/writing
  Postgres; lobby lists are refreshed via normal navigation/polling or room
  events. Initial room page render loads the role-filtered snapshot from
  Postgres (and WebSocket connects for live updates).
- **Local development:** document `vercel dev` for WebSocket upgrade testing
  (or run local Redis via Docker Compose for development; no production Redis
  needed for mocked unit tests). Redis Cloud via Vercel Marketplace gives
  `REDIS_URL`; add local Redis service if desired for integration testing.

### Configuration

- `CODENAMES_MAX_ROOMS` — integer, default `2`; maximum active rooms.
- `CODENAMES_MAX_PLAYERS` — integer, default `10`; per-room capacity and
  maximum total players; minimum start requirement remains 4.
- `REDIS_URL` — Redis Cloud connection URL from Vercel Marketplace Redis
  integration (standard Redis protocol); server-only.

### Authorization and security

- All game pages and APIs/WS require `member` or `admin`; guests get
  `/pending`/403; signed-out get `/login`/401.
- Every action re-checks session user, room membership, team, spymaster flag,
  room/game state, and turn ownership in Postgres; never trust client claims.
- Spymaster-only payload fields (map colors, unrevealed card colors, assassin)
  are stripped server-side for guesser/other-team projections; tests assert
  guessers never receive hidden colors.
- Redis/DB credentials stay server-only; WebSocket messages use JSON with
  schema validation and size limits.
- Rate/abuse handling: reject actions from non-members, invalid positions,
  wrong turns, duplicate spymasters, over-capacity rooms; ignore stale version
  events.

## Calls made by the builder

- Route names: `/games` lobby and `/games/codenames/[roomId]` room.
- Env names `CODENAMES_MAX_ROOMS` (default 2) and `CODENAMES_MAX_PLAYERS`
  (default 10, minimum 4 to start); invalid config falls back to defaults.
- Word list in code (~400 English Codenames-style words), server-side random
  draws without duplicates; random starting team gets 9 agents, other 8, 7
  neutral, 1 black.
- Clue validation: single trimmed word + integer 1–9; reject clues matching an
  unrevealed board word; enforce `number + 1` guesses.
- Agreements count currently connected active-team guessers (excluding
  spymaster); selection change resets agreements; reconnect restores pending
  selection but user must agree; zero connected guessers prevents reveal.
- Randomize keeps spymaster flags attached and keeps the earliest-joined
  spymaster on a team if multiple land there, clearing extras.
- Any player can leave a room/game at any time (including playing); leaving
  recalculates agreements and closes the room if the last member leaves. If a
  spymaster leaves or disconnects during play, the room pauses until they
  rejoin/reconnect; their seat stays reserved and no one can claim it (no
  timeout or automatic handover in this milestone).
- Any room member can start Play again (new waiting game preserving
  members/team/spymaster selections); old game rows stay for history/audit.
- Any board/word/map change, team/spymaster change, player join/leave, or
  randomize resets both Ready states; finished-room joiners stay on the
  finished board view until Play again.
- Use Redis pub/sub for live events and Postgres version checks; WS endpoint
  `/api/codenames/ws`; local WS testing via `vercel dev`.

## What is left to the builder

- Exact Drizzle schema/constraints/indexes and migration.
- Shared game engine functions (pure rule validation/transitions), transaction
  locking/versioning, and role-filtered snapshot projections.
- WebSocket handler implementation on Vercel Functions, Redis pub/sub
  subscriber management per instance, reconnect/resync protocol, and REST/WS
  action routing.
- Lobby/room UI components for waiting/playing/finished states, team picking,
  board editor, spymaster/guesser views, theming with existing four themes.
- Config/env documentation (`.env.example`, README, Vercel Marketplace Redis
  setup, Fluid Compute note, local `vercel dev`/Redis instructions).
- Tests for engine rules, authorization, projections, room/team invariants,
  reconnect state, and UI flows; manual multi-browser WebSocket verification.
