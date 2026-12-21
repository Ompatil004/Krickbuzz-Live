import { WebSocketServer } from 'ws';
import { matchHub } from './matchHub.js';

const HEARTBEAT_INTERVAL_MS = 30000;

/**
 * Attaches a native WebSocket server at /ws?matchId=demo&since=0
 * to the provided HTTP server.
 */
export function attachWebSocketServer(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const matchId = url.searchParams.get('matchId')?.trim() || 'demo';
    const sinceRaw = url.searchParams.get('since') ?? '0';
    const since = Number(sinceRaw);

    if (!Number.isInteger(since) || since < 0) {
      ws.close(1008, 'Invalid "since" parameter');
      return;
    }

    matchHub.addClient(ws, matchId, since);
  });

  const heartbeatTimer = setInterval(() => {
    matchHub.pingAll();
  }, HEARTBEAT_INTERVAL_MS);

  wss.on('close', () => {
    clearInterval(heartbeatTimer);
    matchHub.closeAll();
  });

  return wss;
}
