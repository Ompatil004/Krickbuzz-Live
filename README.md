# Krikbuzz Live

A production-quality, real-time cricket match centre with AI commentary, live ball-by-ball updates over native WebSockets, fan predictions, leaderboard, and interactive match chat.

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router, Axios, Lucide React, Offline PWA (`sw.js` + `manifest.webmanifest`)
- **Backend:** Node.js, Express.js, MongoDB (Mongoose), JWT, bcryptjs, Zod, `ws` (native WebSockets), Redis (`ioredis` pub/sub)
- **AI:** Groq (`openai/gpt-oss-20b` primary) + Google Gemini (`gemini-3.8-flash` fallback) with rate-limit prioritization & grounded deterministic fallbacks
- **Testing:** Vitest, Supertest, MongoDB Memory Server
- **Infrastructure:** Docker Compose (MongoDB + Redis), Vercel (frontend), Render (backend)

## Project Structure

```
krikbuzz-live/
  client/          # React + Vite frontend
  server/          # Express + Mongoose + WebSocket backend
  docs/            # Additional documentation
  docker-compose.yml
  package.json     # npm workspaces root
  .env.example
  README.md
  ARCHITECTURE.md
```

## Getting Started

### 1. Prerequisites

- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- Docker & Docker Compose (for local MongoDB)

### 2. Installation

```bash
npm install
```

### 3. Environment Configuration

Copy `.env.example` to `.env` in the project root and update values as needed:

```bash
cp .env.example .env
```

Required variables:
- `PORT` (default: `5000`)
- `MONGODB_URI` (default: `mongodb://localhost:27017/krikbuzz_live`)
- `JWT_SECRET`
- `JWT_EXPIRES_IN` (default: `7d`)
- `GEMINI_API_KEY` (optional in Phase 1)
- `CLIENT_URL` (default: `http://localhost:5173`)
- `NODE_ENV` (`development` | `production` | `test`)

### 4. Start Local MongoDB

```bash
docker compose up -d
```

### 5. Run the Application

Start the backend server (with watch mode):

```bash
npm run dev:server
```

Start the frontend development server:

```bash
npm run dev:client
```

### 6. Build & Test

Run backend tests:

```bash
npm test
```

Build the frontend for production:

```bash
npm run build:client
```

## API Endpoints

### Health
- `GET /api/health` — Returns `{ "status": "ok" }`

### Authentication

#### `POST /api/auth/signup`
Creates a new `fan` account (public signup always assigns `role: "fan"`).

Request:
```json
{
  "name": "Om Patil",
  "email": "om@example.com",
  "password": "SecurePassword123"
}
```
Response (`201`):
```json
{
  "token": "JWT_TOKEN",
  "user": {
    "id": "USER_ID",
    "name": "Om Patil",
    "email": "om@example.com",
    "role": "fan"
  }
}
```

#### `POST /api/auth/login`
Authenticates an existing user and returns a JWT.

Request:
```json
{
  "email": "om@example.com",
  "password": "SecurePassword123"
}
```
Response (`200`): Same shape as signup.

#### Bearer Token Usage
Include the JWT in the `Authorization` header for protected routes:
```
Authorization: Bearer <JWT_TOKEN>
```

### Admin Bootstrap
Admin accounts cannot be created via public signup. Use the server-side bootstrap script with `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` set in `.env`:

```bash
npm run seed:admin --workspace=server
```

### Matches & Live Balls

- `GET /api/matches` — List all matches with current scoreboard.
- `GET /api/matches/:id` — Get match details and scoreboard (e.g. `/api/matches/demo`).
- `GET /api/matches/:id/balls?since=0` — Get persisted deliveries with `seq > since`, sorted ascending.
- `POST /api/matches/:id/simulate` — Admin-only (`Authorization: Bearer <ADMIN_JWT>`) endpoint to trigger one simulated delivery.

### WebSocket Live Stream & Reconnection

Connect using a standard WebSocket client:

```
ws://localhost:5000/ws?matchId=demo&since=0
```

To reconnect after a drop (e.g. last received `seq` was `12`):

```
ws://localhost:5000/ws?matchId=demo&since=12
```

The server replays all missed deliveries (`seq > 12`) in order before switching to live broadcasts.

### Predictions & Leaderboard

- **Over Numbering:** Zero-based (`over: 0` is the first over). Predictions are only accepted for the next upcoming over before its first delivery is persisted.
- **Buckets & Scoring:** `0-5`, `6-10`, `11+`. Exact match = `10` pts, adjacent bucket = `3` pts, two buckets away = `0` pts.

#### `POST /api/matches/:id/predictions` (Fan only, JWT required)
```json
{
  "innings": 1,
  "over": 2,
  "bucket": "6-10"
}
```

#### `GET /api/matches/:id/predictions/me` (JWT required)
Returns the authenticated user's predictions sorted by `innings` and `over`.

#### `GET /api/matches/:id/leaderboard` (Public)
Returns ranked fan scores (`rank`, `userId`, `name`, `points`, `correctPredictions`, `totalPredictions`).

### AI Commentary, Innings Highlights, Ask the Match & Fan Chat

- **LLM Configuration:** Set `GROQ_API_KEY` (primary, `GROQ_MODEL`) and/or `GEMINI_API_KEY` (`GEMINI_MODEL`) in `.env`. Set `REDIS_URL` to enable horizontal WebSocket scaling across instances.
- **AI Commentary (Every Ball):** Generated asynchronously for each delivery from factual ball payload only without blocking the live feed. Emits `{ type: "commentary:update", matchId, seq, commentary }` over WebSocket.
- **AI Innings Summary (G2):** Generates 3 grounded highlights when an innings concludes and emits `{ type: "innings:summary", matchId, data }` over WebSocket.
- **`POST /api/matches/:id/ask`:** Grounded match Q&A backed by deterministic MongoDB queries plus strict live-context LLM fallback that refuses non-match or unsupported queries.
- **`POST /api/matches/:id/chat`** (Fan only, JWT required): Rate-limited to 5 messages per 10 seconds per user per match (`429`). Moderated by AI (`422` if blocked) with deterministic spam/abuse fallback on AI outage. Broadcasts `{ type: "chat:message", matchId, data }` over WebSocket.
- **`GET /api/matches/:id/chat`** (Public): Returns recent approved messages in chronological order.

### Frontend & Bonus Features

- **Features:** Mobile-first live match centre for `demo` with real-time scoreboard, current-over balls + full commentary feed, over predictions (`0-5`, `6-10`, `11+`), live leaderboard, YouTube/Instagram-style auto-scrolling Fan Chat, Ask the Match Q&A, and fan Sign In / Sign Up.
- **Bonus Features:** Voice "Ask the match" (Web Speech API mic input & spoken answers), Web Notifications & in-app banners for live wickets, and Offline PWA scorecard caching (`sw.js` + `manifest.webmanifest` + `localStorage` snapshot).
- **Frontend Environment Variables:**
  - `VITE_API_URL` (default `/api` for Vite dev proxy)
  - `VITE_WS_URL` (optional; defaults to current host `ws://` or `wss://`)
- **Frontend Tests:** `npm run test --workspace=client`
