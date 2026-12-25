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
- **Multi-Instance Scaling (`websocket/redisPubSub.js`, `simulator/ballSimulator.js`):**
  - Optional `REDIS_URL` enables a Redis pub/sub bridge across multiple backend instances, while `Match` uses atomic distributed leases (`simulatorOwner`, `simulatorLeaseUntil`) so concurrent servers never double-bowl.

## Phase 4: Cricket Predictions & Live Leaderboard (Current)

- **Prediction Lifecycle & Over Locking (`services/predictionService.js`):**
  - `submitPrediction()` runs inside `enqueueForMatch(matchId, ...)` — the exact same per-match serialization queue used by `persistAndScoreBall()`. This prevents race conditions between prediction submission and the first delivery of an over.
  - Predictions are scoped by `{ userId, matchId, matchCycleId, innings, over }` so continuous demo match cycles always open Over 0 cleanly without cycle collisions.
- **Automatic Scoring & Idempotency:**
  - When the first delivery of `over > 0` is persisted (or immediately when an innings/match concludes), `scoringService.js` triggers `scoreCompletedOver(matchId, innings, over, matchCycleId)`.
  - `actualRuns` is computed via MongoDB aggregation (`SUM(Ball.totalRuns)` scoped by `matchCycleId`).
  - Each pending prediction is updated atomically with `Prediction.findOneAndUpdate({ _id, status: 'pending' }, { $set: { status: 'scored', actualRuns, points } })`, making duplicate scoring impossible.
  - On startup, `recoverPendingPredictions()` scores any completed overs left pending before a restart.
- **Leaderboard & Realtime Events:**
  - `getLeaderboard()` aggregates `Prediction` by `userId` and joins `users` via `$lookup` (projecting only `name`, never `email`).
  - After scoring commits, `matchHub.broadcastLeaderboard()` emits `{ type: "leaderboard:update", matchId, data: { leaderboard } }` to all live clients.

## Phase 5: Groq/Gemini AI, Innings Highlights, Ask the Match & Fan Chat (Current)

- **AI Gateway (`ai/geminiService.js`):** Dual-provider LLM client (`GROQ_API_KEY` primary, `GEMINI_API_KEY` fallback) with serialized slot queue, priority headroom reservation for interactive requests, 8s timeout, and 60s circuit breaker.
- **Every-Ball Async Commentary (`ai/commentaryService.js`):** Claims balls atomically (`commentaryStatus: 'processing'`), sends only factual delivery JSON, persists commentary, and broadcasts `commentary:update` without blocking live balls.
- **AI Innings Summary (`ai/inningsSummaryService.js`):** Generates 3 grounded highlights when an innings concludes and broadcasts `innings:summary` with deterministic fallback.
- **Grounded Ask the Match (`ai/matchQueryService.js`, `services/askMatchService.js`):** Parses natural-language questions into deterministic MongoDB queries and falls back to strict live-context LLM Q&A with explicit refusals for unrelated or missing-data queries.
- **Moderation & Chat (`ai/moderationService.js`, `services/rateLimitService.js`, `services/chatService.js`):** Enforces 5 msg / 10s / user / match rate limiting (`429`) before AI moderation (`422` on abuse, local spam/abuse fallback on AI outage); broadcasts approved messages via `chat:message`.

## Phase 6 & Bonus: Complete Frontend, Offline PWA, Voice & Wicket Alerts (Current)

- **State & Auth (`client/src/context/AuthContext.jsx`, `client/src/services/api.js`):**
  - JWT and user profile are stored in `localStorage` and attached via an Axios request interceptor (`Authorization: Bearer <token>`).
- **Real-Time WebSocket Hook (`client/src/hooks/useMatchSocket.js`):**
  - Maintains a single native `WebSocket` connection to `/ws?matchId=demo&since=<lastSeq>`.
  - Deduplicates incoming `ball` events by `seq`, updates commentary in place on `commentary:update`, updates leaderboard on `leaderboard:update`, appends `chat:message`, and attaches `innings:summary` highlights.
  - Reconnects automatically with capped exponential backoff (1s to 15s).
- **Offline PWA, Voice & Alerts (`client/public/sw.js`, `client/public/manifest.webmanifest`, `client/src/components/AskMatch.jsx`, `client/src/utils/notifications.js`):**
  - Service worker + `localStorage` snapshot cache keep the latest scorecard available offline.
  - Web Speech API microphone input supports Voice "Ask the match", and Web Notifications + in-app status banners alert fans on live wickets.
