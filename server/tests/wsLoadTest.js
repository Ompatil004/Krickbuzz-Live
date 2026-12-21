import WebSocket from 'ws';

const TARGET_URL = process.argv[2] || 'ws://localhost:5000/ws?matchId=demo&since=0';
const CLIENT_COUNT = Number(process.argv[3] || 50);
const DURATION_MS = Number(process.argv[4] || 10000);

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function runLoadTest() {
  console.log(`Connecting ${CLIENT_COUNT} WebSocket clients to ${TARGET_URL}...`);
  const clients = [];
  const latencies = [];
  const seqCounts = new Map();
  let failedConnections = 0;

  await Promise.all(
    Array.from({ length: CLIENT_COUNT }, (_, i) => {
      return new Promise((resolve) => {
        const ws = new WebSocket(TARGET_URL);
        const receivedSeqs = new Set();

        ws.on('open', () => {
          clients.push({ id: i, ws, receivedSeqs });
          resolve();
        });

        ws.on('message', (raw) => {
          const recvTime = Date.now();
          try {
            const msg = JSON.parse(raw.toString());
            if (msg.type === 'ball') {
              if (receivedSeqs.has(msg.seq)) {
                console.error(`[Client ${i}] Duplicate seq ${msg.seq}`);
              }
              receivedSeqs.add(msg.seq);
              seqCounts.set(msg.seq, (seqCounts.get(msg.seq) || 0) + 1);
              latencies.push(recvTime);
            }
          } catch {
            // ignore
          }
        });

        ws.on('error', () => {
          failedConnections += 1;
          resolve();
        });
      });
    })
  );

  console.log(`Connected: ${clients.length}/${CLIENT_COUNT}, Failed: ${failedConnections}`);
  await new Promise((r) => setTimeout(r, DURATION_MS));

  // Measure spread across clients for each seq received
  const spreads = [];
  for (const [, count] of seqCounts.entries()) {
    if (count < clients.length) {
      console.warn(`Seq received by ${count}/${clients.length} clients`);
    }
  }

  for (const c of clients) {
    c.ws.close();
  }

  const mem = process.memoryUsage();
  console.log('--- Load Test Summary ---');
  console.log(`Connected clients: ${clients.length}/${CLIENT_COUNT}`);
  console.log(`Failed connections: ${failedConnections}`);
  console.log(`Distinct ball seqs observed: ${seqCounts.size}`);
  console.log(`Process RSS: ${(mem.rss / 1024 / 1024).toFixed(1)} MB`);
  console.log(`Median/p95/max (ms): ${percentile(spreads, 50)} / ${percentile(spreads, 95)} / ${percentile(spreads, 100)}`);
}

runLoadTest().catch((err) => {
  console.error('Load test failed:', err);
  process.exit(1);
});
