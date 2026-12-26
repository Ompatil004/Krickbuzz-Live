import http from 'http';
import mongoose from 'mongoose';
import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { ensureDemoMatch, ensureInitialWorldCupHistory } from './services/matchInitService.js';
import { recoverPendingPredictions } from './services/predictionService.js';
import { recoverPendingCommentary } from './ai/commentaryService.js';
import { attachWebSocketServer } from './websocket/websocketServer.js';
import { matchHub } from './websocket/matchHub.js';
import { createRedisPubSub } from './websocket/redisPubSub.js';
import { startSimulator, stopAllSimulators } from './simulator/ballSimulator.js';

let server;
let wss;
let redisPubSub;
let isShuttingDown = false;

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(`[Server] Received ${signal}, shutting down gracefully...`);

  stopAllSimulators();

  if (redisPubSub) {
    matchHub.detachPubSub();
    await redisPubSub.close();
  }

  if (wss) {
    await new Promise((resolve) => wss.close(resolve));
  }

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  await mongoose.disconnect();
  console.log('[Server] Shutdown complete.');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

async function startServer() {
  try {
    // 1. Environment already validated on import of env.js
    // 2. Connect to MongoDB
    await connectDatabase(env.MONGODB_URI);

    // 3. Initialize demo match, initial World Cup history & recover pending jobs
    const demoMatch = await ensureDemoMatch();
    await ensureInitialWorldCupHistory();
    await recoverPendingPredictions(demoMatch.matchId);
    recoverPendingCommentary(demoMatch.matchId).catch((err) => {
      console.error('[Commentary] Startup recovery error:', err.message);
    });

    // 4. Create HTTP server
    server = http.createServer(app);

    // 5. Optionally attach Redis pub/sub for horizontal WebSocket scaling
    if (env.REDIS_URL) {
      try {
        redisPubSub = await createRedisPubSub(env.REDIS_URL, {
          onMessage: (envelope) => matchHub.handleRemoteBroadcast(envelope),
        });
        matchHub.attachPubSub(redisPubSub);
      } catch (err) {
        console.warn(`[Redis] Unavailable (${err.message}); running local single-instance WebSocket hub`);
      }
    }

    // 6. Attach WebSocket server
    wss = attachWebSocketServer(server);

    // 6. Start Express HTTP listener
    await new Promise((resolve) => {
      server.listen(env.PORT, resolve);
    });
    console.log(`[Server] Krikbuzz Live API listening on port ${env.PORT} (${env.NODE_ENV})`);

    // 7. Start demo match simulator if enabled
    if (demoMatch.simulatorEnabled) {
      startSimulator(demoMatch.matchId, {
        onBallGenerated: (ball, match) => matchHub.broadcastBall(ball, match),
      });
    }
  } catch (err) {
    console.error('[Server] Startup aborted due to initialization error:', err.message);
    process.exit(1);
  }
}

startServer();
