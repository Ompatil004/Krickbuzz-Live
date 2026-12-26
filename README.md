# Krikbuzz Live

A real-time, mobile-first cricket match centre with sub-second WebSocket score updates, loss-less ball replay on reconnect, AI commentary, over predictions, live leaderboard, moderated fan chat, and grounded AI match Q&A.

## Live Deployment

- **Live Web App (Incognito Ready):** https://krickbuzz-live-1.onrender.com
- **Backend API & WebSocket Base:** https://krickbuzz-live-44wt.onrender.com
- **Health Check:** https://krickbuzz-live-44wt.onrender.com/api/health (`{ "status": "ok" }`)
- **GitHub Repository:** https://github.com/Ompatil004/Krickbuzz-Live

---

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router, Axios, Lucide React, Service Worker + Web App Manifest (`sw.js`, `manifest.webmanifest`)
- **Backend:** Node.js (`>=20`), Express.js, Mongoose (MongoDB), JWT, `bcryptjs`, Zod, `ws` (native WebSockets), `ioredis` (Redis Pub/Sub)
- **AI Gateway:** Groq (`openai/gpt-oss-20b` primary + multi-model fallback) and Google Gemini (`gemini-3.8-flash` fallback), rate-limited and protected by deterministic statistical/regex fallbacks
- **Testing:** Vitest, Supertest, Testing Library, `mongodb-memory-server`
- **Infrastructure:** Docker Compose (MongoDB + Redis), Render (Static Frontend + Node Web Service + Upstash Redis / MongoDB Atlas)

---

## Project Structure

```text
krikbuzz-live/
├── client/                  # React + Vite mobile-first web client & PWA
├── server/                  # Express API, WebSocket hub, simulator, AI services
├── docs/                    # Verification & QA evidence
├── docker-compose.yml       # Local MongoDB + Redis services
├── render.yaml              # Render deployment blueprint
├── .env.example             # Environment variable template
├── README.md
└── ARCHITECTURE.md
```

---

## Setup Guide

### 1. Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- Docker & Docker Compose (for local MongoDB and Redis)

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables (`.env.example`)

Copy [`.env.example`](.env.example) to `.env` in the repository root:

```bash
cp .env.example .env
```

All variables defined in `.env.example`:

| Variable | Default / Example | Purpose |
|---|---|---|
| `PORT` | `5000` | Express & WebSocket server port |
| `MONGODB_URI` | `mongodb://localhost:27017/krikbuzz_live` | MongoDB connection URI |
| `JWT_SECRET` | `change_this_to_a_long_random_secret_in_production` | Secret used to sign Bearer JWT tokens |
| `JWT_EXPIRES_IN` | `7d` | JWT expiration window |
| `GROQ_API_KEY` | *(optional)* | Primary LLM API key for commentary, moderation & Q&A |
| `GROQ_MODEL` | `openai/gpt-oss-20b` | Primary Groq model (`allam-2-7b`, `openai/gpt-oss-120b`, etc. fallback) |
| `GEMINI_API_KEY` | *(optional)* | Secondary LLM fallback API key |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Gemini model ID |
| `REDIS_URL` | *(optional)* | Redis URL (`redis://...` or `rediss://...`) for multi-instance WS Pub/Sub |
| `CLIENT_URL` | `http://localhost:5173` | Allowed CORS origin(s), comma-separated |
| `NODE_ENV` | `development` | `development` \| `production` \| `test` |
| `ADMIN_EMAIL` | *(optional)* | Used only by `npm run seed:admin --workspace=server` |
| `ADMIN_PASSWORD` | *(optional)* | Admin bootstrap password (never committed to Git) |
| `ADMIN_NAME` | *(optional)* | Admin display name |
| `VITE_API_URL` | `/api` | Frontend REST base URL (set to `https://<api>/api` in prod) |
| `VITE_WS_URL` | *(optional)* | Frontend WebSocket URL (set to `wss://<api>/ws` in prod) |

> If no LLM keys are set (or quotas are exhausted), the server runs cleanly using deterministic commentary, moderation, innings summary, and match Q&A fallbacks.

### 4. Start Local Infrastructure (MongoDB & Redis)

```bash
docker compose up -d
```

### 5. Run Locally

```bash
# Terminal 1: Start Express + WebSocket + Ball Simulator
npm run dev:server

# Terminal 2: Start React + Vite dev server
npm run dev:client
```

Open `http://localhost:5173` in your browser.

### 6. Run Tests & Production Build

```bash
# Server unit + integration + contract tests (103 tests)
npm test --workspace=server

# Client UI + accessibility + PWA tests (17 tests)
npm test --workspace=client

# Production client bundle
npm run build:client
```

---

## Test Logins & Role Provisioning

| Role | How to Access | Notes |
|---|---|---|
| **Fan (`role: "fan"`)** | Click **Sign In / Sign Up** in the top navigation bar (or `POST /api/auth/signup`), enter any name, email, and password (min 6 chars). | Public signup always assigns `role: "fan"` server-side (any client-supplied `role` is ignored). Fans can predict overs, chat, earn leaderboard points, and choose Gen-Z emoji avatars. |
| **Admin (`role: "admin"`)** | Provisioned exclusively server-side via environment variables: set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` in `.env` and run `npm run seed:admin --workspace=server`. | Admin credentials are **never** hardcoded in the repository. Admins can trigger `POST /api/matches/:id/simulate`, while fans receive `403 Forbidden`. |

Example curl flow to test fan login on the live API:

```bash
curl -X POST https://krickbuzz-live-44wt.onrender.com/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Demo Fan","email":"demofan_test@example.com","password":"Password123!"}'
```

---

## Feature Status

### Core Requirements (Mandatory)

| ID | Area | Status | Implementation Highlights |
|---|---|---|---|
| **M1** | Auth & Roles | **Implemented & Tested** | `POST /api/auth/signup` & `/login` with `bcryptjs` + JWT; server-enforced `fan` and `admin` roles (`401`/`403`), Zod validation. |
| **M2** | Live Feed & Scorecard | **Implemented & Tested** | Continuous `demo` match cycling India vs rotating international teams (excl. PAK) + 2-innings T20 logic, strictly monotonic `seq`, legal-ball over calculation, bowling 4-over caps, CRR/RRR, win probability. |
| **M3** | Realtime WS + Replay | **Implemented & Tested** | Native `ws` at `/ws?matchId=<id>&since=<seq>` delivering every ball `< 1s`; reconnect replay queue merges DB catch-up + live buffer without gaps or duplicates. |
| **M4** | Predictions & Leaderboard | **Implemented & Tested** | Pre-over bucket lock (`0-5`, `6-10`, `11+`), 1 prediction per fan per over per cycle, auto-scoring (`10` exact / `3` adjacent), live WS `leaderboard:update`, streaks & fan badges. |
| **M5** | Fan Chat & Moderation | **Implemented & Tested** | Realtime `chat:message` broadcast, YouTube/Instagram-style auto-scroll UI, 5 msgs / 10s rate limit (`429`), AI + deterministic fallback moderation (`422` on abuse). |
| **M6** | AI Commentary & Ask Match | **Implemented & Tested** | Non-blocking per-ball AI commentary (`commentary:update`) with multi-variant fallback; Ask the Match backed by DB stats + strict grounded LLM fallback rejecting non-match/unknown stats. |
| **M7** | Product Quality | **Implemented & Tested** | Responsive mobile-first dark UI, loading/empty/error states, WAI-ARIA tablist keyboard navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`), screen-reader live regions. |

### Good-to-Have & Bonus Features

| ID | Feature | Status | Implementation Highlights |
|---|---|---|---|
| **G1** | Multi-Instance WS Scaling | **Implemented & Verified** | `ioredis` Pub/Sub channel (`krikbuzz:ws:*`) + atomic MongoDB simulator lease lock (`simulatorOwner`, `simulatorLeaseUntil`) prevent double-bowling across instances. |
| **G2** | AI Innings Summary | **Implemented & Tested** | Generates 3 grounded highlights when each innings concludes and emits `innings:summary` over WebSocket. |
| **Bonus 1** | Wicket Push / Alerts | **Implemented & Tested** | Browser Web Notifications API (`Notification`) + live in-app wicket alert banner on `wicket === true`. |
| **Bonus 2** | Offline PWA Scorecard | **Implemented & Tested** | `client/public/sw.js` + `manifest.webmanifest` + `localStorage` scorecard snapshot allow offline viewing of the latest match state. |
| **Bonus 3** | Voice "Ask the Match" | **Implemented & Tested** | Web Speech API (`SpeechRecognition` + `speechSynthesis`) lets fans ask match questions by voice and hear answers read aloud. |
| **Schedule** | India Schedule & History | **Implemented & Tested** | Interactive `Schedule` view showing Live fixture, Future Matches rotation, and the latest **5** Past Matches (`MatchHistory`). |

---

## Required API & WebSocket Contract

| Endpoint / Channel | Auth | Description |
|---|---|---|
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` -> `{ token, user }` |
| `POST /api/auth/login` | Public | `{ email, password }` -> `{ token, user }` |
| `GET /api/matches` | Public | Lists matches (`demo`) and `schedule` (`live`, `upcoming`, latest 5 `past`) |
| `GET /api/matches/schedule` | Public | Returns rotating fixture schedule (`live`, `upcoming`, latest 5 `past`) |
| `GET /api/matches/:id/balls?since=<seq>` | Public | Returns `{ "balls": [...] }` sorted ascending with `seq > since` |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls then streams `{ "type": "ball", "seq": <int>, ... }` and live events |
| `POST /api/matches/:id/predictions` | Fan JWT | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`), locked once over starts |
| `GET /api/matches/:id/predictions/me` | Fan JWT | Returns authenticated fan's predictions for current match cycle |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked fan leaderboard (`rank`, `userId`, `name`, `points`, `correctPredictions`) |
| `POST /api/matches/:id/chat` | Fan JWT | `{ text }` — rate limited (5 / 10s -> `429`), AI moderated (`422` if abusive) |
| `GET /api/matches/:id/chat` | Public | Returns approved chat history in chronological order |
| `POST /api/matches/:id/ask` | Public | `{ question }` -> `{ "answer": "..." }` grounded strictly in stored match data |
| `POST /api/matches/:id/simulate` | Admin JWT | Forces one simulated delivery (`403` for fans) |

---

## AI Usage Log

### 1. Runtime Application AI Models & Guardrails

| Feature | Provider & Model | Guardrails & Fallback |
|---|---|---|
| Ball-by-Ball Commentary | Groq (`openai/gpt-oss-20b` primary) -> Gemini (`gemini-3.8-flash` fallback) | Asynchronous (`never` blocks WebSocket ball fan-out); receives only factual delivery JSON; falls back to varied, over/wicket/boundary-aware templates when quotas trip or offline. |
| AI Innings Highlights (G2) | Groq -> Gemini | Summarizes computed innings scorecard & top performers into 3 highlights; deterministic highlight fallback on error. |
| Fan Chat Moderation | Groq -> Gemini | Checks `{ text }` after 5 msg / 10s rate-limit gate; returns HTTP `422` on hate/abuse/spam with deterministic profanity/spam fallback if AI is unavailable. |
| Ask the Match Q&A | Deterministic MongoDB Parser + Groq/Gemini Fallback | Parses player stats (incl. first-name aliases like `virat`, `rohit`, `jadeja`), scores, wickets, run rates, win %, and squad status directly from MongoDB; LLM fallback receives *only* serialized match/innings context and refuses non-match or unanswerable questions (`"I can only answer questions about the current match."`). |

### 2. Development AI Assistant Usage Log

| Stage | How AI Was Used | Human Review & Verification |
|---|---|---|
| Architecture & Realtime Engine | Designed per-match promise queue (`enqueueForMatch`), `ws` replay buffer race-condition fix, and MongoDB lease-locked ball simulator. | Verified via 39 concurrency, replay, and full 20-over T20 tests (`cricketEngine.test.js`). |
| AI Integration & Rate Hardening | Built dual Groq/Gemini serialized gateway with interactive slot reservation, circuit breaker, and deterministic fallbacks. | Tested against live 429 quota failures and unit-tested (`aiAndChat.test.js`). |
| Frontend UI/UX & Bonus Features | Iterated responsive dark stadium dashboard, Predict & Win cards, auto-scrolling Fan Chat, PWA offline cache, Web Notifications, and Voice Ask. | Verified across WAI-ARIA tests (`tabsAccessibility.test.jsx`), Vitest (`app.test.jsx`), Vite builds, and live incognito Chrome browser checks. |
| Multi-Instance Redis & QA | Added `ioredis` pub/sub WebSocket bridge (`redisPubSub.js`) and audited production endpoints against the evaluation rubric. | Verified live Render deployments (`krickbuzz-live-1.onrender.com` & `krickbuzz-live-44wt.onrender.com`) and scanned git history for zero leaked secrets. |
