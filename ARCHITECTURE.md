# Krikbuzz Live — System Architecture

## 1. High-Level System Diagram

```mermaid
flowchart TB
    subgraph Clients["Clients (Mobile-First Web & Offline PWA)"]
        UI["React + Vite SPA\n(Scoreboard, Predictions, Chat, Ask AI)"]
        SW["Service Worker (sw.js)\n+ localStorage Offline Cache"]
        Voice["Web Speech API\n+ Web Notifications"]
        UI --- SW
        UI --- Voice
    end

    subgraph RenderAPI["Backend Service (Node.js + Express + ws)"]
        REST["Express REST API\n/api/health, /api/auth/*, /api/matches/*"]
        WSHub["Native ws Hub\n/ws?matchId=demo&since=<seq>"]
        Sim["Ball Simulator Loop (<=2.5s)\n+ Distributed Lease Lock"]
        Queue["Per-Match Serialization Queue\n(enqueueForMatch)"]
        Score["Scoring & Prediction Engine"]
        AI["AI Gateway (Groq primary / Gemini fallback)\nSerialized Queue + Circuit Breaker + Fallbacks"]

        Sim --> Queue
        REST --> Queue
        Queue --> Score
        Score --> WSHub
        Score -. async non-blocking .-> AI
        AI -. commentary:update / innings:summary .-> WSHub
    end

    subgraph Data["Persistence & Horizontal Pub/Sub"]
        Mongo[("MongoDB Atlas / Local\nusers, matches, balls,\npredictions, chatmessages, matchhistories")]
        Redis[("Redis (Upstash / Local)\nioredis Pub/Sub\nkrikbuzz:ws:*")]
    end

    UI -- "HTTPS REST (Bearer JWT)" --> REST
    UI <-- "WSS /ws?matchId=demo&since=seq" --> WSHub
    REST --> Mongo
    Score --> Mongo
    AI --> Mongo
    WSHub <--> Redis
```

### Component Overview

- **Frontend (`client/`):** React + Vite SPA styled with Tailwind CSS. Maintains a single WebSocket connection (`useMatchSocket.js`) tracking `lastSeq` across reconnects, caches the latest match snapshot in `localStorage` + Service Worker (`public/sw.js`) for offline scorecard resilience, and offers Voice Ask the Match + live wicket alerts.
- **REST & Auth Layer (`server/src/routes/`, `middleware/`):** Express API validated with Zod. Public signup enforces `role: "fan"`, `bcryptjs` hashes passwords, and `requireAuth` / `requireRole` protect fan predictions, fan chat, and admin simulation (`401`/`403`).
- **Ball Simulator (`server/src/simulator/`):** Runs an async loop at `<=2.5s` cadence per live match with a MongoDB atomic lease (`simulatorOwner`, `simulatorLeaseUntil`) so scaled instances never double-bowl. Supports realistic 2-innings T20 play, toss, rotating India fixtures (excluding PAK), 1-minute post-match celebration pause, and `MatchHistory` archival.
- **WebSocket Hub & Race-Free Replay (`server/src/websocket/matchHub.js`):**
  1. New/reconnecting client connects to `/ws?matchId=<id>&since=<seq>`.
  2. Client is registered in `replaying` state immediately so incoming live balls during the DB read are queued in a bounded `replayBuffer` (`500` items max).
  3. Server fetches `Ball.find({ matchId, matchCycleId, seq: { $gt: since } }).sort({ seq: 1 })`.
  4. Historical balls are sent in strict ascending `seq` order, then `replayBuffer` is sorted and deduplicated against `lastSentSeq` before flipping the socket to `live`.
  5. Clients with `bufferedAmount > 1 MB` are closed to protect server memory.

---

## 2. Data Model (MongoDB / Mongoose)

| Collection (`Model`) | Purpose | Key Fields | Indexes |
|---|---|---|---|
| `users` (`User`) | Fan & Admin accounts | `name`, `email`, `passwordHash` (`select: false`), `role` (`fan` \| `admin`) | `{ email: 1 }` (`unique`) |
| `matches` (`Match`) | Live & active match state | `matchId` (`demo`), `title`, `status`, `teamA`, `teamB`, `currentInnings`, `battingTeam`, `bowlingTeam`, `scoreboard` (`runs`, `wickets`, `legalBalls`, `overs`, `runRate`), `target`, `winner`, `firstInningsScore`, `matchCycleId`, `scheduleIndex`, `matchNumber`, `lastSeq`, `simulatorOwner`, `simulatorLeaseUntil`, `toss` | `{ matchId: 1 }` (`unique`) |
| `balls` (`Ball`) | Immutable delivery feed | `matchId`, `matchCycleId`, `seq`, `innings`, `over`, `ballInOver`, `legalDelivery`, `batterRuns`, `extraType`, `extraRuns`, `totalRuns`, `wicket`, `wicketType`, `batter`, `bowler`, `commentary`, `commentaryStatus` | `{ matchId: 1, seq: 1 }` (`unique`) |
| `predictions` (`Prediction`) | Over predictions & scores | `userId`, `matchId`, `matchCycleId`, `innings`, `over`, `bucket` (`0-5`, `6-10`, `11+`), `points`, `status` (`pending` \| `scored`), `actualRuns` | `{ userId: 1, matchId: 1, matchCycleId: 1, innings: 1, over: 1 }` (`unique`); `{ matchId: 1, matchCycleId: 1, innings: 1, over: 1, status: 1 }` |
| `chatmessages` (`ChatMessage`) | Moderated fan chat | `userId`, `matchId`, `text`, `moderationStatus` (`approved` \| `flagged` \| `removed`), `createdAt` | `{ matchId: 1, createdAt: -1 }` |
| `matchhistories` (`MatchHistory`) | Completed fixture archive | `matchId`, `matchCycleId`, `matchNumber`, `title`, `venue`, `teamA`, `teamB`, `toss`, `firstInningsScore`, `secondInningsScore`, `winner`, `playerOfTheMatch`, `inningsSummaries`, `completedAt` | `{ matchId: 1, matchCycleId: 1 }` (`unique`); `{ completedAt: -1 }` |

### Key Data Integrity Rules
- **Monotonic Delivery Sequence:** `Ball.seq` is assigned inside `enqueueForMatch(matchId, ...)` and persisted *before* WebSocket broadcast (`persistAndScoreBall`). A DB failure never leaks phantom balls to clients.
- **Exact Over Lock & Scoring:** `submitPrediction()` runs in the same `enqueueForMatch` serialization queue as ball persistence, eliminating race conditions when Over `N` bowls its first delivery. Scoring uses atomic `findOneAndUpdate({ _id, status: 'pending' }, ...)` to guarantee no duplicate points.
- **Cycle Isolation:** `matchCycleId` increments whenever the endless demo loop rotates to the next fixture, allowing over numbers (`0..19`) and leaderboard/schedule history to coexist cleanly across matches.

---

## 3. Architectural Trade-Offs & Scaling

### 1. Native `ws` + Redis Pub/Sub vs. Socket.IO
- **Choice:** Native `ws` at `/ws?matchId=<id>&since=<seq>` paired with an optional `ioredis` pub/sub fan-out layer (`redisPubSub.js`).
- **Trade-off:** Native `ws` requires explicit heartbeat (`30s` ping/pong), custom JSON event framing, and a manual replay buffer during reconnect catch-up. In exchange, it keeps handshake/frame overhead tiny, avoids Socket.IO polling upgrades, and guarantees exact contract compliance for automated WebSocket clients.

### 2. Per-Match Serialization Queue + MongoDB Distributed Lease vs. External Job Broker
- **Choice:** In-process async promise queue (`enqueueForMatch`) for strict `seq`/over-lock ordering plus an atomic MongoDB lease (`simulatorOwner` + `simulatorLeaseUntil`) so only one replica bowls for `demo` at a time.
- **Trade-off:** Zero extra queue infrastructure (BullMQ/Kafka) is needed on free/small deployments, while remaining safe across 2+ Render instances once `REDIS_URL` is configured. For multi-match sharding (`100+` concurrent matches), partitioning matches across dedicated simulator workers would be the next step.

### 3. Asynchronous Non-Blocking AI vs. Synchronous Commentary
- **Choice:** Deliveries persist and fan out immediately; AI commentary runs asynchronously via an atomic `commentaryStatus: 'processing'` claim and broadcasts `commentary:update`, with a 60s circuit breaker and multi-variant deterministic fallbacks.
- **Trade-off:** Some clients briefly see the fast factual delivery first and see LLM commentary enrich in place ~0.5–1.5s later, rather than holding the live scoreboard hostage to third-party LLM latency or rate limits.

### 4. Deterministic MongoDB Queries + Grounded LLM Fallback vs. Pure LLM Q&A
- **Choice:** `matchQueryService.js` answers structured questions (top scorer, runs/fours/sixes, player aliases like `virat`/`rohit`/`jadeja`, wickets, run rate, win probability, playing XI) directly from MongoDB `Ball` aggregations, and only falls back to the LLM with strict match-context JSON and explicit off-topic refusal.
- **Trade-off:** Slightly more parser logic to maintain, but eliminates hallucinated scores or invented statistics even under noisy user prompts.

### 5. What Breaks First at 100,000 Concurrent Fans?
1. **Single-Process WebSocket Fan-Out & Socket Limits (First to break):** Broadcasting every 2.5s ball, commentary update, and chat message to 100k sockets inside one Node event loop saturates CPU serialization, memory (`ws` per-socket buffers), and OS file descriptors.
   - *Fix:* Run stateless WebSocket edge pods horizontally behind an L7 load balancer, fan out via Redis Pub/Sub (or Redis Streams/NATS), and pre-serialize JSON event strings once per broadcast instead of per socket.
2. **Reconnect Replay Storms on MongoDB (`/balls?since=...` & WS Replay):** If 100k mobile users lose cell signal simultaneously on a boundary/wicket and reconnect with `since`, 100k uncached MongoDB range queries will spike DB CPU/IOPS.
   - *Fix:* Cache recent ball slices `(matchCycleId, since -> tail)` in Redis / CDN edge with short TTLs (`1–2s`) and serve `/api/matches/:id/balls` from read replicas or Redis sorted sets.
3. **Chat Rate Limiting & LLM Quota:** Currently `rateLimitService.js` checks in-memory timestamps per instance, and Groq/Gemini free tiers cap RPM/RPD quickly under heavy fan chat + Ask traffic.
   - *Fix:* Move chat rate limiting to Redis (`INCR`/`EXPIRE`), deduplicate common Ask the Match queries in Redis cache (`10s` TTL), and keep deterministic moderation/QA fallbacks active during traffic spikes.
