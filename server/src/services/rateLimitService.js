const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

// Map<`${userId}:${matchId}`, number[]>
const buckets = new Map();

/**
 * Sliding-window rate limiter: 5 messages per 10 seconds per user per match.
 * In-memory for single-instance deployment; replaceable with Redis in scaling phase.
 */
export function checkChatRateLimit(userId, matchId, now = Date.now()) {
  const key = `${userId}:${matchId}`;
  const timestamps = buckets.get(key) || [];
  const valid = timestamps.filter((ts) => now - ts < WINDOW_MS);

  if (valid.length >= MAX_MESSAGES) {
    const oldest = valid[0];
    const retryAfterMs = Math.max(1, WINDOW_MS - (now - oldest));
    buckets.set(key, valid);
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  valid.push(now);
  buckets.set(key, valid);
  return { allowed: true, retryAfterSeconds: 0 };
}

export function resetChatRateLimits() {
  buckets.clear();
}
