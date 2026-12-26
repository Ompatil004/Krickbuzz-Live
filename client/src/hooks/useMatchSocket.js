import { useEffect, useRef, useState } from 'react';
import { getWsBaseUrl } from '../config/env';

/**
 * Reusable native WebSocket hook for a live cricket match.
 * Tracks last received `seq` and passes `?since=` on reconnect with capped exponential backoff.
 */
export function useMatchSocket(
  matchId,
  {
    initialSince = 0,
    enabled = true,
    onBall,
    onCommentary,
    onLeaderboard,
    onChatMessage,
    onInningsSummary,
    onScheduleUpdate,
  } = {}
) {
  const [connectionStatus, setConnectionStatus] = useState('reconnecting');
  const lastSeqRef = useRef(initialSince);
  const retriesRef = useRef(0);
  const callbacksRef = useRef({
    onBall,
    onCommentary,
    onLeaderboard,
    onChatMessage,
    onInningsSummary,
    onScheduleUpdate,
  });

  callbacksRef.current = {
    onBall,
    onCommentary,
    onLeaderboard,
    onChatMessage,
    onInningsSummary,
    onScheduleUpdate,
  };

  useEffect(() => {
    if (initialSince > lastSeqRef.current) {
      lastSeqRef.current = initialSince;
    }
  }, [initialSince]);

  useEffect(() => {
    if (!enabled || !matchId) return undefined;

    let ws = null;
    let reconnectTimer = null;
    let unmounted = false;

    function connect() {
      if (unmounted) return;
      setConnectionStatus(retriesRef.current > 0 ? 'reconnecting' : 'reconnecting');

      const baseUrl = getWsBaseUrl();
      const url = `${baseUrl}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeqRef.current}`;

      ws = new WebSocket(url);

      ws.onopen = () => {
        if (unmounted) return;
        retriesRef.current = 0;
        setConnectionStatus('live');
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'ball') {
            if (msg.seq <= lastSeqRef.current) return;
            lastSeqRef.current = msg.seq;
            callbacksRef.current.onBall?.(msg);
          } else if (msg.type === 'commentary:update') {
            callbacksRef.current.onCommentary?.(msg);
          } else if (msg.type === 'leaderboard:update') {
            callbacksRef.current.onLeaderboard?.(msg.data?.leaderboard || []);
          } else if (msg.type === 'chat:message') {
            callbacksRef.current.onChatMessage?.(msg.data);
          } else if (msg.type === 'innings:summary') {
            callbacksRef.current.onInningsSummary?.(msg.data);
          } else if (msg.type === 'schedule:update') {
            callbacksRef.current.onScheduleUpdate?.(msg.data);
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnectionStatus('disconnected');
        const delay = Math.min(1000 * Math.pow(2, retriesRef.current), 15000);
        retriesRef.current += 1;
        reconnectTimer = setTimeout(() => {
          if (!unmounted) {
            setConnectionStatus('reconnecting');
            connect();
          }
        }, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.onopen = () => ws.close();
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.onopen = null;
          ws.close();
        }
      }
    };
  }, [matchId, enabled]);

  return { connectionStatus, lastSeqRef };
}
