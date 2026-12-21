# Krikbuzz Live — System Architecture

## Overview

Krikbuzz Live is structured as an npm-workspaces monorepo with a clear separation between the React/Vite client (`client/`) and the Node.js/Express backend (`server/`).

```
[ React + Vite Client ] <--- HTTP /api/* ---> [ Express API ] <--- Mongoose ---> [ MongoDB ]
         ^                                            |
         |-------------- WebSocket /ws ---------------|
                        (ws library)
```

## Phase 1: Project Foundation (Current)

- **Monorepo:** npm workspaces (`client`, `server`).
- **Backend (`server/src/`):**
  - `config/env.js`: Loads `.env` and validates required environment variables with Zod.
  - `config/db.js`: Mongoose connection manager with explicit error logging.
  - `middleware/errorHandler.js`: Centralized 404 and error-handling middleware.
  - `controllers/healthController.js` & `routes/healthRoutes.js`: `GET /api/health` returning `{ "status": "ok" }`.
- **Frontend (`client/src/`):**
  - Mobile-first Tailwind CSS shell with React Router and an Axios client (`services/api.js`) wired to `/api`.
- **Infrastructure:** `docker-compose.yml` for local MongoDB.

## Phase 2: Authentication, Authorization & Database Models (Current)

- **Authentication Flow:**
  - `POST /api/auth/signup` and `POST /api/auth/login` validate payloads with Zod (`validators/authValidators.js`), normalize emails (lowercase + trim), hash/verify passwords with `bcryptjs`, and issue signed JWTs (`services/authService.js`).
  - Public signup hardcodes `role: 'fan'` and ignores any client-supplied role.
  - `passwordHash` is excluded from default Mongoose queries (`select: false`) and never returned in API responses.
- **Authorization Flow:**
  - `requireAuth` (`middleware/authMiddleware.js`) verifies the `Authorization: Bearer <token>` header, checks JWT signature/expiration, and loads the user into `req.user` (returning `401` on failure).
  - `requireRole(...roles)` (`middleware/roleMiddleware.js`) enforces role-based access control (returning `403` when an authenticated `fan` accesses an `admin` route).
  - Admin accounts are provisioned via `server/src/scripts/createAdmin.js` using environment variables.
- **Database Models & Indexing (`server/src/models/`):**
  - `User`: unique index on `email`.
  - `Match`: unique index on `matchId` (supports `demo` and future matches) with embedded `scoreboard`.
  - `Ball`: unique compound index on `{ matchId: 1, seq: 1 }` for globally ordered deliveries independent of over/ball numbering; `commentary` is nullable.
  - `Prediction`: unique compound index on `{ userId: 1, matchId: 1, innings: 1, over: 1 }` to enforce one prediction per user per over.
  - `ChatMessage`: compound index on `{ matchId: 1, createdAt: -1 }` for fast recent-message retrieval.

## Phase 3: Real-Time Cricket Engine, Simulator & WebSocket Hub (Current)

- **Demo Match Initialization (`services/matchInitService.js`):**
  - On startup, `ensureDemoMatch()` idempotently ensures `matchId: "demo"` (`India` vs `Australia`, `status: "live"`, `simulatorEnabled: true`) exists without overwriting existing scores or ball history.
- **Ball Simulator (`simulator/ballGenerator.js`, `simulator/ballSimulator.js`):**
  - Uses a serialized `setTimeout` async loop (2500ms interval) per `matchId` so deliveries never overlap.
  - Errors are caught and logged without killing the simulator loop.
- **Scoring & Consistency (`services/scoringService.js`):**
  - Per-match promise queue serializes `seq` assignment, `Ball` persistence, and `Match.scoreboard` updates.
  - `Ball` is persisted to MongoDB *before* `matchHub.broadcastBall()` is called; failed persistence never broadcasts.
  - Overs use `floor(legalBalls / 6) + "." + (legalBalls % 6)`; run rate handles `legalBalls === 0` safely.
- **WebSocket Hub & Replay Race-Condition Handling (`websocket/matchHub.js`, `websocket/websocketServer.js`):**
  - Native `ws` server mounted at `/ws?matchId=demo&since=0`.
  - On connect, clients are immediately registered in `replaying` mode. Live balls arriving during the MongoDB `Ball.find({ seq: { $gt: since } })` query are buffered in `replayBuffer` (capped at 500).
  - Once historical balls are sent, `replayBuffer` is sorted, deduplicated against `lastSentSeq`, and flushed before switching to live mode.
  - Includes 30s ping/pong heartbeat and 1 MB `bufferedAmount` slow-consumer protection.
- **Current Scaling Limitations:**
  - Single-process in-memory `matchHub` and per-match simulator; horizontal scaling across multiple backend instances will be added via Redis pub/sub in a later phase.

## Phase 4: Cricket Predictions & Live Leaderboard (Current)

- **Prediction Lifecycle & Over Locking (`services/predictionService.js`):**
  - `submitPrediction()` runs inside `enqueueForMatch(matchId, ...)` — the exact same per-match serialization queue used by `persistAndScoreBall()`. This prevents race conditions between prediction submission and the first delivery of an over.
  - Zero-based over numbering is used consistently. Once a delivery for `over` is persisted in `Ball`, `over` is locked and predictions open for `over + 1`.
- **Automatic Scoring & Idempotency:**
  - When the first delivery of `over > 0` is persisted, `scoringService.js` triggers `scoreCompletedOver(matchId, innings, over - 1)`.
  - `actualRuns` is computed via MongoDB aggregation (`SUM(Ball.totalRuns)` including wides, no-balls, byes, and leg-byes).
  - Each pending prediction is updated atomically with `Prediction.findOneAndUpdate({ _id, status: 'pending' }, { $set: { status: 'scored', actualRuns, points } })`, making duplicate scoring impossible.
  - On startup, `recoverPendingPredictions()` scores any completed overs left pending before a restart.
- **Leaderboard & Realtime Events:**
  - `getLeaderboard()` aggregates `Prediction` by `userId` and joins `users` via `$lookup` (projecting only `name`, never `email`).
  - After scoring commits, `matchHub.broadcastLeaderboard()` emits `{ type: "leaderboard:update", matchId, data: { leaderboard } }` to all live clients.

## Phase 5: Gemini AI, Ask the Match & Fan Chat (Current)

- **Gemini Service (`ai/geminiService.js`):** Bounded concurrency (max 3), 8s timeout, and exponential backoff retries.
- **Async Commentary (`ai/commentaryService.js`):** Claims balls atomically (`commentaryStatus: 'processing'`), sends only factual ball data, persists commentary, and broadcasts `commentary:update` without ever blocking live ball delivery. Recovers pending/failed jobs on startup.
- **Grounded Ask the Match (`ai/matchQueryService.js`, `services/askMatchService.js`):** Parses natural-language questions into deterministic MongoDB queries so numerical facts are never fabricated.
- **Moderation & Chat (`ai/moderationService.js`, `services/rateLimitService.js`, `services/chatService.js`):** Enforces 5 msg / 10s / user / match rate limiting before calling Gemini moderation; fails closed (`503`) on AI outage; broadcasts approved messages via `chat:message`.

## Phase 6: Complete Frontend Architecture (Current)

- **State & Auth (`client/src/context/AuthContext.jsx`, `client/src/services/api.js`):**
  - JWT and user profile are stored in `localStorage` and attached via an Axios request interceptor (`Authorization: Bearer <token>`).
- **Real-Time WebSocket Hook (`client/src/hooks/useMatchSocket.js`):**
  - Maintains a single native `WebSocket` connection to `/ws?matchId=demo&since=<lastSeq>`.
  - Deduplicates incoming `ball` events by `seq`, updates commentary in place on `commentary:update`, updates leaderboard on `leaderboard:update`, and appends `chat:message` events.
  - Reconnects automatically with capped exponential backoff (1s to 15s).
- **Responsive UI (`client/src/pages/HomePage.jsx`, `client/src/components/*`):**
  - Mobile-first single-column layout (`360px`–`768px`) expanding to a 3-column desktop grid (`1366px+`) with `Scoreboard`, `BallFeed`, `AskMatch`, `PredictionPanel`, `Leaderboard`, and `FanChat`.

## Planned Architecture (Upcoming Phases)

1. **Authentication & Authorization:**
   - `models/User.js`, `controllers/authController.js`, `middleware/auth.js`.
   - JWT-based stateless auth with `fan` and `admin` roles and `bcryptjs` password hashing.
2. **Match & Ball Data Model:**
   - Persistent `Match` and `Ball` collections in MongoDB.
   - Globally increasing ball `sequence` numbers per match.
   - Always-live `demo` match with deterministic cricket score calculation (runs, wickets, overs, extras).
3. **Ball Simulator & Native WebSockets:**
   - `simulator/`: Generates at least one delivery every 3 seconds for active matches.
   - `websocket/`: Native `ws` server mounted at `/ws?matchId=demo&since=0` supporting live broadcast and ordered reconnect replay (`since` sequence).
4. **Predictions & Leaderboard:**
   - `models/Prediction.js` with ball-level locking and automated scoring upon delivery completion.
5. **Realtime Chat & AI Integration:**
   - Rate-limited match chat with AI moderation.
   - Google Gemini API (`ai/`) for ball-by-ball commentary and data-grounded "Ask the Match" Q&A, with graceful fallback when `GEMINI_API_KEY` is absent or unavailable.
6. **Horizontal Scaling:**
   - Redis pub/sub adapter for broadcasting WebSocket events across multiple backend instances.
