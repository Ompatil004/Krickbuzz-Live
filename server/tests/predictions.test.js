import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import http from 'http';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import WebSocket from 'ws';
import { MongoMemoryServer } from 'mongodb-memory-server';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Match from '../src/models/Match.js';
import Ball from '../src/models/Ball.js';
import Prediction from '../src/models/Prediction.js';
import { ensureDemoMatch } from '../src/services/matchInitService.js';
import { persistAndScoreBall } from '../src/services/scoringService.js';
import {
  getPredictionBucket,
  calculatePredictionPoints,
  scoreCompletedOver,
  recoverPendingPredictions,
} from '../src/services/predictionService.js';
import { attachWebSocketServer } from '../src/websocket/websocketServer.js';
import { matchHub } from '../src/websocket/matchHub.js';

let mongoServer;
let httpServer;
let wss;
let wsBaseUrl;

async function signupFan(name, email) {
  const res = await request(app).post('/api/auth/signup').send({
    name,
    email,
    password: 'SecurePassword123',
  });
  return res.body;
}

function connectWs(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${path}`);
    const messages = [];
    ws.on('message', (data) => messages.push(JSON.parse(data.toString())));
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForEvent(messages, type, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const found = messages.find((m) => m.type === type);
      if (found) {
        clearInterval(timer);
        resolve(found);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for event "${type}"`));
      }
    }, 20);
  });
}

function legalBall(runs = 1) {
  return () => ({
    legalDelivery: true,
    batterRuns: runs,
    extraType: null,
    extraRuns: 0,
    totalRuns: runs,
    wicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
  });
}

async function bowlFullOver(matchId, runsPerBall = 1) {
  for (let i = 0; i < 6; i++) {
    const { ball } = await persistAndScoreBall(matchId, legalBall(runsPerBall));
    matchHub.broadcastBall(ball);
  }
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Match.syncIndexes(),
    Ball.syncIndexes(),
    Prediction.syncIndexes(),
  ]);

  httpServer = http.createServer(app);
  wss = attachWebSocketServer(httpServer);
  await new Promise((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address();
  wsBaseUrl = `ws://127.0.0.1:${port}`;
}, 120000);

afterAll(async () => {
  if (wss) await new Promise((resolve) => wss.close(resolve));
  if (httpServer) await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

beforeEach(async () => {
  matchHub.closeAll();
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
  ]);
});

describe('Prediction Submission', () => {
  it('1. Authenticated fan submits valid prediction', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    expect(res.status).toBe(201);
    expect(res.body.prediction).toEqual({
      innings: 1,
      over: 0,
      bucket: '6-10',
      points: 0,
      status: 'pending',
    });
  });

  it('2. Invalid bucket is rejected with 400', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '100+' });

    expect(res.status).toBe(400);
  });

  it('3. Missing fields are rejected with 400', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1 });

    expect(res.status).toBe(400);
  });

  it('4. Missing authentication returns 401', async () => {
    await ensureDemoMatch();
    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .send({ innings: 1, over: 0, bucket: '0-5' });

    expect(res.status).toBe(401);
  });

  it('5. Unknown match returns 404', async () => {
    const { token } = await signupFan('Fan One', 'fan1@example.com');
    const res = await request(app)
      .post('/api/matches/unknown/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });

    expect(res.status).toBe(404);
  });

  it('6. Duplicate prediction returns 409', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    const dup = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });

    expect(dup.status).toBe(409);
  });

  it('7 & 8. Fan cannot predict already-started over, but can predict next upcoming over', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    // Start over 0
    await persistAndScoreBall('demo', legalBall(1));

    const lockedRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    expect(lockedRes.status).toBe(400);

    const openRes = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(openRes.status).toBe(201);
  });

  it('9. Frontend cannot impersonate another user via body userId', async () => {
    await ensureDemoMatch();
    const fan1 = await signupFan('Fan One', 'fan1@example.com');
    const fan2 = await signupFan('Fan Two', 'fan2@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${fan1.token}`)
      .send({ userId: fan2.user.id, innings: 1, over: 0, bucket: '6-10' });

    const stored = await Prediction.findOne({ matchId: 'demo', over: 0 });
    expect(stored.userId.toString()).toBe(fan1.user.id);
  });

  it('10. Admin cannot submit fan predictions (403)', async () => {
    await ensureDemoMatch();
    const passwordHash = await bcrypt.hash('AdminPassword123', 10);
    await User.create({
      name: 'Admin',
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
    });

    const login = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPassword123',
    });

    const res = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    expect(res.status).toBe(403);
  });
});

describe('Prediction Scoring & Recovery', () => {
  it('11, 12, 13. Scoring buckets: exact=10, adjacent=3, two away=0', () => {
    expect(getPredictionBucket(5)).toBe('0-5');
    expect(getPredictionBucket(8)).toBe('6-10');
    expect(getPredictionBucket(11)).toBe('11+');

    expect(calculatePredictionPoints('6-10', '6-10')).toBe(10);
    expect(calculatePredictionPoints('0-5', '6-10')).toBe(3);
    expect(calculatePredictionPoints('6-10', '11+')).toBe(3);
    expect(calculatePredictionPoints('0-5', '11+')).toBe(0);
    expect(calculatePredictionPoints('11+', '0-5')).toBe(0);
  });

  it('14, 15, 16, 17. Wides, no-balls, byes, and leg-byes count toward over total', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    // Wide (1) + No-ball with 4 (5) + Bye (1) + Leg-bye (1) + 4 dots = 8 runs
    await persistAndScoreBall('demo', () => ({
      legalDelivery: false, batterRuns: 0, extraType: 'wide', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: false, batterRuns: 4, extraType: 'noball', extraRuns: 1, totalRuns: 5,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 0, extraType: 'bye', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 0, extraType: 'legbye', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    for (let i = 0; i < 4; i++) {
      await persistAndScoreBall('demo', legalBall(0));
    }

    // Trigger over 1 start
    await persistAndScoreBall('demo', legalBall(0));

    const pred = await Prediction.findOne({ matchId: 'demo', over: 0 });
    expect(pred.status).toBe('scored');
    expect(pred.actualRuns).toBe(8);
    expect(pred.points).toBe(10);
  });

  it('18 & 19. Incomplete overs are not scored; completed overs are scored automatically', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    await bowlFullOver('demo', 1); // 6 runs in over 0
    let pred = await Prediction.findOne({ matchId: 'demo', over: 0 });
    expect(pred.status).toBe('pending'); // over 1 hasn't started yet

    await persistAndScoreBall('demo', legalBall(1)); // first ball of over 1
    pred = await Prediction.findOne({ matchId: 'demo', over: 0 });
    expect(pred.status).toBe('scored');
    expect(pred.points).toBe(10);
  });

  it('20. Duplicate scoring is prevented', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'fan1@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    await bowlFullOver('demo', 1);
    const res1 = await scoreCompletedOver('demo', 1, 0);
    const res2 = await scoreCompletedOver('demo', 1, 0);

    expect(res1.scoredCount).toBe(1);
    expect(res2.scoredCount).toBe(0);
  });

  it('21. Pending predictions recover after simulated server restart', async () => {
    await ensureDemoMatch();
    const { user } = await signupFan('Fan One', 'fan1@example.com');

    await bowlFullOver('demo', 1);
    await persistAndScoreBall('demo', legalBall(1)); // over 1 started

    // Simulate a pending prediction left unscored before crash
    await Prediction.create({
      userId: user.id,
      matchId: 'demo',
      innings: 1,
      over: 0,
      bucket: '6-10',
      status: 'pending',
    });

    const recovered = await recoverPendingPredictions('demo');
    expect(recovered).toBe(1);

    const pred = await Prediction.findOne({ userId: user.id, over: 0 });
    expect(pred.status).toBe('scored');
    expect(pred.points).toBe(10);
  });

  it('22. Multiple users are scored correctly', async () => {
    await ensureDemoMatch();
    const f1 = await signupFan('Fan One', 'f1@example.com');
    const f2 = await signupFan('Fan Two', 'f2@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${f1.token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${f2.token}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });

    await bowlFullOver('demo', 1); // 6 runs -> 6-10
    await persistAndScoreBall('demo', legalBall(0));

    const p1 = await Prediction.findOne({ userId: f1.user.id });
    const p2 = await Prediction.findOne({ userId: f2.user.id });
    expect(p1.points).toBe(10);
    expect(p2.points).toBe(3);
  });
});

describe('Leaderboard & Prediction History', () => {
  it('23, 24, 25, 26. Leaderboard ranks by points then correctPredictions, handles empty, never exposes emails', async () => {
    await ensureDemoMatch();

    const emptyRes = await request(app).get('/api/matches/demo/leaderboard');
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.leaderboard).toEqual([]);

    const f1 = await signupFan('Fan One', 'f1@example.com');
    const f2 = await signupFan('Fan Two', 'f2@example.com');

    await Prediction.create([
      { userId: f1.user.id, matchId: 'demo', innings: 1, over: 0, bucket: '6-10', points: 10, status: 'scored' },
      { userId: f2.user.id, matchId: 'demo', innings: 1, over: 0, bucket: '0-5', points: 3, status: 'scored' },
    ]);

    const res = await request(app).get('/api/matches/demo/leaderboard');
    expect(res.status).toBe(200);
    expect(res.body.leaderboard).toHaveLength(2);
    expect(res.body.leaderboard[0].rank).toBe(1);
    expect(res.body.leaderboard[0].name).toBe('Fan One');
    expect(res.body.leaderboard[0].email).toBeUndefined();
    expect(res.body.leaderboard[1].rank).toBe(2);
  });

  it('27. Prediction history only returns authenticated user records', async () => {
    await ensureDemoMatch();
    const f1 = await signupFan('Fan One', 'f1@example.com');
    const f2 = await signupFan('Fan Two', 'f2@example.com');

    await Prediction.create([
      { userId: f1.user.id, matchId: 'demo', innings: 1, over: 0, bucket: '6-10' },
      { userId: f2.user.id, matchId: 'demo', innings: 1, over: 0, bucket: '0-5' },
    ]);

    const res = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', `Bearer ${f1.token}`);

    expect(res.status).toBe(200);
    expect(res.body.predictions).toHaveLength(1);
    expect(res.body.predictions[0].bucket).toBe('6-10');
  });
});

describe('WebSocket Leaderboard Events & Concurrency', () => {
  it('28, 29, 30. Leaderboard update is broadcast to multiple clients while ball events still work', async () => {
    await ensureDemoMatch();
    const f1 = await signupFan('Fan One', 'f1@example.com');

    await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${f1.token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });

    const c1 = await connectWs('/ws?matchId=demo&since=0');
    const c2 = await connectWs('/ws?matchId=demo&since=0');

    await bowlFullOver('demo', 1);
    await persistAndScoreBall('demo', legalBall(0)); // triggers scoring of over 0

    const [ev1, ev2] = await Promise.all([
      waitForEvent(c1.messages, 'leaderboard:update'),
      waitForEvent(c2.messages, 'leaderboard:update'),
    ]);

    expect(ev1.data.leaderboard[0].points).toBe(10);
    expect(ev2.data.leaderboard[0].points).toBe(10);
    expect(c1.messages.some((m) => m.type === 'ball')).toBe(true);

    c1.ws.close();
    c2.ws.close();
  });

  it('31. Simultaneous duplicate submissions are prevented', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'f1@example.com');

    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 0, bucket: '6-10' }),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 0, bucket: '6-10' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('32. Prediction submission racing with over start cannot bypass locking', async () => {
    await ensureDemoMatch();
    const { token } = await signupFan('Fan One', 'f1@example.com');

    // Start over 0 and submit prediction for over 0 concurrently
    const [, predRes] = await Promise.all([
      persistAndScoreBall('demo', legalBall(1)),
      request(app)
        .post('/api/matches/demo/predictions')
        .set('Authorization', `Bearer ${token}`)
        .send({ innings: 1, over: 0, bucket: '6-10' }),
    ]);

    expect(predRes.status).toBe(400);
  });

  it('33. Simultaneous scoring attempts do not award duplicate points', async () => {
    await ensureDemoMatch();
    const { user } = await signupFan('Fan One', 'f1@example.com');
    await bowlFullOver('demo', 1);

    await Prediction.create({
      userId: user.id,
      matchId: 'demo',
      innings: 1,
      over: 0,
      bucket: '6-10',
      status: 'pending',
    });

    const [s1, s2] = await Promise.all([
      scoreCompletedOver('demo', 1, 0),
      scoreCompletedOver('demo', 1, 0),
    ]);

    expect(s1.scoredCount + s2.scoredCount).toBe(1);
  });

  it('34. Scopes over lock, uniqueness, and scoring by matchCycleId across looping cycles', async () => {
    await ensureDemoMatch();
    const { user, token } = await signupFan('Cycle Fan', 'cycle@example.com');

    // Cycle 1: user predicts over 0 and over 0 is played with 4 runs (0-5)
    const c1Pred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '0-5' });
    expect(c1Pred.status).toBe(201);

    for (let i = 0; i < 6; i++) {
      await persistAndScoreBall('demo', legalBall(i === 0 ? 4 : 0));
    }
    await persistAndScoreBall('demo', legalBall(0)); // start over 1 -> scores Cycle 1 over 0

    // Transition demo match to Cycle 2 while preserving Cycle 1 balls in DB
    await Match.updateOne(
      { matchId: 'demo' },
      {
        $set: {
          matchCycleId: 2,
          status: 'live',
          currentInnings: 1,
          scoreboard: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 },
        },
      }
    );

    // Cycle 2 over 0 must be open and allow the same user to predict over 0 again
    const c2Pred = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ innings: 1, over: 0, bucket: '11+' });
    expect(c2Pred.status).toBe(201);

    // Play 6 deliveries of 2 runs each = 12 runs in Cycle 2 over 0 (11+)
    for (let i = 0; i < 6; i++) {
      await persistAndScoreBall('demo', legalBall(2));
    }
    await persistAndScoreBall('demo', legalBall(0)); // start Cycle 2 over 1 -> scores Cycle 2 over 0

    const storedC2 = await Prediction.findOne({
      userId: user.id,
      matchId: 'demo',
      matchCycleId: 2,
      over: 0,
    }).lean();
    expect(storedC2.status).toBe('scored');
    expect(storedC2.actualRuns).toBe(12); // must NOT add Cycle 1 runs (4)
    expect(storedC2.points).toBe(10);
  });
});
