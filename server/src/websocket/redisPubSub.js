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
  const pub = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
  });
  const sub = new Redis(redisUrl, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
  });

  pub.on('error', (err) => {
    console.warn('[Redis:pub] Error:', err.message);
  });
  sub.on('error', (err) => {
    console.warn('[Redis:sub] Error:', err.message);
  });

  await Promise.all([pub.connect(), sub.connect()]);

  sub.on('message', (incomingChannel, raw) => {
    if (incomingChannel !== channel || !onMessage) return;
    try {
      const parsed = JSON.parse(raw);
      onMessage(parsed);
    } catch {
      // Ignore malformed pub/sub payloads
    }
  });

  await sub.subscribe(channel);
  console.log(`[Redis] Subscribed to pub/sub channel "${channel}"`);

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
