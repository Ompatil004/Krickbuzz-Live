import Redis from 'ioredis';

const DEFAULT_CHANNEL = 'krikbuzz:ws:events';

/**
 * Creates a Redis Pub/Sub bridge for horizontal WebSocket fan-out across
 * multiple backend instances (G1).
 */
export async function createRedisPubSub(
  redisUrl,
  { channel = DEFAULT_CHANNEL, onMessage } = {}
) {
  const isTls = redisUrl.startsWith('rediss://');
  const sharedOpts = {
    lazyConnect: true,
    enableReadyCheck: false,
    keepAlive: 15000,
    ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
  };
  const pub = new Redis(redisUrl, {
    ...sharedOpts,
    maxRetriesPerRequest: 2,
  });
  const sub = new Redis(redisUrl, {
    ...sharedOpts,
    maxRetriesPerRequest: null,
  });

  pub.on('error', (err) => {
    console.warn('[Redis:pub] Error:', err.message);
  });
  sub.on('error', (err) => {
    console.warn('[Redis:sub] Error:', err.message);
  });

  sub.on('message', (incomingChannel, raw) => {
    if (incomingChannel !== channel || !onMessage) return;
    try {
      const parsed = JSON.parse(raw);
      onMessage(parsed);
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });

  await Promise.all([pub.connect(), sub.connect()]);
  await sub.subscribe(channel);
  console.log(`[Redis] Subscribed to pub/sub channel "${channel}"`);

  // Automatically re-subscribe if Upstash drops & ioredis reconnects the socket
  sub.on('ready', () => {
    sub.subscribe(channel).catch(() => {});
  });

  return {
    async publish(payload) {
      try {
        await pub.publish(channel, JSON.stringify(payload));
      } catch (err) {
        console.warn('[Redis:pub] Publish failed:', err.message);
      }
    },
    async close() {
      await Promise.allSettled([sub.unsubscribe(channel), sub.quit(), pub.quit()]);
    },
  };
}
