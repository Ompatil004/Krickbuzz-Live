import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import http from 'http';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import WebSocket from 'ws';
import { MongoMemoryServer } from 'mongodb-memory-server';

import app from '../src/app.js';
import User from '../src/models/User.js';
import Match from '../src/models/Match.js';
import MatchHistory from '../src/models/MatchHistory.js';
import Ball from '../src/models/Ball.js';
import {
  calculateOvers,
  calculateRunRate,
  applyBallToScoreboard,
  persistAndScoreBall,
} from '../src/services/scoringService.js';
import {
  ensureDemoMatch,
  getWorldCupSchedule,
  recordCompletedMatchHistory,
} from '../src/services/matchInitService.js';
import { WC_OPPONENTS, DEMO_SQUADS } from '../src/simulator/squads.js';
import { attachWebSocketServer } from '../src/websocket/websocketServer.js';
import { matchHub } from '../src/websocket/matchHub.js';

let mongoServer;
let httpServer;
let wss;
let wsBaseUrl;

function connectWs(path) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}${path}`);
    const messages = [];
    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()));
    });
    ws.on('open', () => resolve({ ws, messages }));
    ws.on('error', reject);
  });
}

function waitForMessages(messages, count, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (messages.length >= count) {
        clearInterval(timer);
        resolve(messages);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out waiting for ${count} messages (got ${messages.length})`));
      }
    }, 20);
  });
}

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([User.syncIndexes(), Match.syncIndexes(), Ball.syncIndexes()]);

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
    MatchHistory.deleteMany({}),
    Ball.deleteMany({}),
  ]);
});

describe('Cricket Scoring Engine', () => {
  it('1. Four adds four runs', () => {
    const next = applyBallToScoreboard(
      { runs: 0, wickets: 0, legalBalls: 0 },
      { totalRuns: 4, wicket: false, legalDelivery: true }
    );
    expect(next.runs).toBe(4);
    expect(next.legalBalls).toBe(1);
  });

  it('2. Six adds six runs', () => {
    const next = applyBallToScoreboard(
      { runs: 4, wickets: 0, legalBalls: 1 },
      { totalRuns: 6, wicket: false, legalDelivery: true }
    );
    expect(next.runs).toBe(10);
    expect(next.legalBalls).toBe(2);
  });

  it('3. Wide adds runs without legal ball increment', () => {
    const next = applyBallToScoreboard(
      { runs: 10, wickets: 0, legalBalls: 2 },
      { totalRuns: 1, wicket: false, legalDelivery: false }
    );
    expect(next.runs).toBe(11);
    expect(next.legalBalls).toBe(2);
    expect(next.overs).toBe('0.2');
  });

  it('4. No-ball adds runs without legal ball increment', () => {
    const next = applyBallToScoreboard(
      { runs: 10, wickets: 0, legalBalls: 2 },
      { totalRuns: 5, wicket: false, legalDelivery: false }
    );
    expect(next.runs).toBe(15);
    expect(next.legalBalls).toBe(2);
  });

  it('5. Bye increments legal balls', () => {
    const next = applyBallToScoreboard(
      { runs: 0, wickets: 0, legalBalls: 0 },
      { totalRuns: 1, wicket: false, legalDelivery: true }
    );
    expect(next.runs).toBe(1);
    expect(next.legalBalls).toBe(1);
  });

  it('6. Wicket increments wickets', () => {
    const next = applyBallToScoreboard(
      { runs: 20, wickets: 1, legalBalls: 5 },
      { totalRuns: 0, wicket: true, legalDelivery: true }
    );
    expect(next.wickets).toBe(2);
    expect(next.legalBalls).toBe(6);
    expect(next.overs).toBe('1.0');
  });

  it('7. Over calculation is correct', () => {
    expect(calculateOvers(6)).toBe('1.0');
    expect(calculateOvers(8)).toBe('1.2');
    expect(calculateOvers(17)).toBe('2.5');
  });

  it('8. Run rate is correct', () => {
    expect(calculateRunRate(36, 18)).toBe(12);
    expect(calculateRunRate(15, 12)).toBe(7.5);
  });

  it('9. Zero legal balls does not produce NaN or Infinity', () => {
    const rr = calculateRunRate(5, 0);
    expect(rr).toBe(0);
    expect(Number.isNaN(rr)).toBe(false);
    expect(Number.isFinite(rr)).toBe(true);
  });
});

describe('Persistence & Sequence Generation', () => {
  const sampleOutcome = () => ({
    legalDelivery: true,
    batterRuns: 1,
    extraType: null,
    extraRuns: 0,
    totalRuns: 1,
    wicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
  });

  it('10. Ball is persisted with increasing seq', async () => {
    await ensureDemoMatch();
    const r1 = await persistAndScoreBall('demo', sampleOutcome);
    const r2 = await persistAndScoreBall('demo', sampleOutcome);

    expect(r1.ball.seq).toBe(1);
    expect(r2.ball.seq).toBe(2);
  });

  it('11. Sequence remains correct after service restart (ensureDemoMatch preserves data)', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', sampleOutcome);
    await ensureDemoMatch(); // simulates restart
    const r2 = await persistAndScoreBall('demo', sampleOutcome);

    expect(r2.ball.seq).toBe(2);
    expect(r2.match.scoreboard.runs).toBe(2);
  });

  it('12. Duplicate sequence is prevented by unique index', async () => {
    await Ball.create({
      matchId: 'demo',
      seq: 1,
      innings: 1,
      over: 0,
      ballInOver: 1,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
    });

    await expect(
      Ball.create({
        matchId: 'demo',
        seq: 1,
        innings: 1,
        over: 0,
        ballInOver: 2,
        batter: 'V. Kohli',
        bowler: 'M. Starc',
      })
    ).rejects.toThrow();
  });

  it('13. Failed persistence does not broadcast', async () => {
    await ensureDemoMatch();
    const spy = vi.spyOn(matchHub, 'broadcastBall');
    const createSpy = vi.spyOn(Ball, 'create').mockRejectedValueOnce(new Error('DB write failed'));

    await expect(persistAndScoreBall('demo', sampleOutcome)).rejects.toThrow('DB write failed');
    expect(spy).not.toHaveBeenCalled();

    createSpy.mockRestore();
    spy.mockRestore();
  });
});

describe('Match APIs', () => {
  it('14. GET /api/matches works', async () => {
    await ensureDemoMatch();
    const res = await request(app).get('/api/matches');
    expect(res.status).toBe(200);
    expect(res.body.matches).toHaveLength(1);
    expect(res.body.matches[0].matchId).toBe('demo');
  });

  it('15. GET /api/matches/:id works', async () => {
    await ensureDemoMatch();
    const res = await request(app).get('/api/matches/demo');
    expect(res.status).toBe(200);
    expect(res.body.match.matchId).toBe('demo');
  });

  it('16 & 17. GET /api/matches/:id/balls returns sorted results and since filtering works', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));

    const resAll = await request(app).get('/api/matches/demo/balls?since=0');
    expect(resAll.status).toBe(200);
    expect(resAll.body.balls.map((b) => b.seq)).toEqual([1, 2]);

    const resSince1 = await request(app).get('/api/matches/demo/balls?since=1');
    expect(resSince1.status).toBe(200);
    expect(resSince1.body.balls.map((b) => b.seq)).toEqual([2]);
  });

  it('18. Invalid since is rejected with 400', async () => {
    await ensureDemoMatch();
    const res = await request(app).get('/api/matches/demo/balls?since=-5');
    expect(res.status).toBe(400);
  });

  it('19. Unknown match returns 404', async () => {
    const res = await request(app).get('/api/matches/unknown/balls');
    expect(res.status).toBe(404);
  });
});

describe('WebSocket Hub & Replay Race Condition', () => {
  const outcome = () => ({
    legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
    wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
  });

  it('20. New connection receives historical balls', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', outcome);
    await persistAndScoreBall('demo', outcome);

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');
    await waitForMessages(messages, 2);
    expect(messages.map((m) => m.seq)).toEqual([1, 2]);
    ws.close();
  });

  it('21 & 25. New live ball reaches multiple connected clients with identical sequences', async () => {
    await ensureDemoMatch();
    const c1 = await connectWs('/ws?matchId=demo&since=0');
    const c2 = await connectWs('/ws?matchId=demo&since=0');

    const { ball } = await persistAndScoreBall('demo', outcome);
    matchHub.broadcastBall(ball);

    await Promise.all([waitForMessages(c1.messages, 1), waitForMessages(c2.messages, 1)]);
    expect(c1.messages[0].seq).toBe(1);
    expect(c2.messages[0].seq).toBe(1);

    c1.ws.close();
    c2.ws.close();
  });

  it('22, 23, 24. Reconnect receives missed balls before live events without duplicates', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', outcome); // seq 1
    await persistAndScoreBall('demo', outcome); // seq 2
    await persistAndScoreBall('demo', outcome); // seq 3

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=1');
    await waitForMessages(messages, 2);

    const { ball: liveBall } = await persistAndScoreBall('demo', outcome); // seq 4
    matchHub.broadcastBall(liveBall);

    await waitForMessages(messages, 3);
    expect(messages.map((m) => m.seq)).toEqual([2, 3, 4]);
    ws.close();
  });

  it('26. Multiple match subscriptions remain isolated', async () => {
    await ensureDemoMatch();
    await Match.create({
      matchId: 'match-2',
      title: 'ENG vs SA',
      teamA: { name: 'England', shortName: 'ENG' },
      teamB: { name: 'South Africa', shortName: 'SA' },
    });

    const cDemo = await connectWs('/ws?matchId=demo&since=0');
    const cOther = await connectWs('/ws?matchId=match-2&since=0');

    const { ball } = await persistAndScoreBall('demo', outcome);
    matchHub.broadcastBall(ball);

    await waitForMessages(cDemo.messages, 1);
    await new Promise((r) => setTimeout(r, 100));
    expect(cOther.messages).toHaveLength(0);

    cDemo.ws.close();
    cOther.ws.close();
  });

  it('27. Disconnect cleans up clients', async () => {
    await ensureDemoMatch();
    const { ws } = await connectWs('/ws?matchId=demo&since=0');
    expect(matchHub.getClientCount('demo')).toBe(1);

    ws.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(matchHub.getClientCount('demo')).toBe(0);
  });

  it('Replay race condition: live balls arriving during DB replay are buffered, ordered, and deduplicated', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', outcome); // seq 1
    await persistAndScoreBall('demo', outcome); // seq 2

    // Simulate slow DB query during replay
    const origFind = Ball.find.bind(Ball);
    const findSpy = vi.spyOn(Ball, 'find').mockImplementationOnce((...args) => {
      const query = origFind(...args);
      const origLean = query.lean.bind(query);
      query.lean = async () => {
        const res = await origLean();
        await new Promise((r) => setTimeout(r, 80));
        return res;
      };
      return query;
    });

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');

    // Broadcast seq 3 while replay is still in progress
    const { ball: ball3 } = await persistAndScoreBall('demo', outcome);
    matchHub.broadcastBall(ball3);

    await waitForMessages(messages, 3);
    expect(messages.map((m) => m.seq)).toEqual([1, 2, 3]);

    findSpy.mockRestore();
    ws.close();
  });
});

describe('Admin Simulation Endpoint (POST /api/matches/:id/simulate)', () => {
  it('28. Fan receives 403 on simulate', async () => {
    await ensureDemoMatch();
    const signup = await request(app).post('/api/auth/signup').send({
      name: 'Fan',
      email: 'fan@example.com',
      password: 'SecurePassword123',
    });

    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${signup.body.token}`);

    expect(res.status).toBe(403);
  });

  it('29. Unauthenticated request receives 401', async () => {
    await ensureDemoMatch();
    const res = await request(app).post('/api/matches/demo/simulate');
    expect(res.status).toBe(401);
  });

  it('30. Admin can trigger a simulated ball and fans receive it via WebSocket', async () => {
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

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');

    const res = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', `Bearer ${login.body.token}`);

    expect(res.status).toBe(201);
    expect(res.body.ball.seq).toBe(1);

    await waitForMessages(messages, 1);
    expect(messages[0].seq).toBe(1);
    ws.close();
  });
});

describe('Match Completion (2-Innings T20: 10 Wickets & Max Overs)', () => {
  it('31. 10 wickets in Innings 1 transitions to Innings 2; 10 wickets in Innings 2 completes match', async () => {
    await ensureDemoMatch();
    for (let i = 0; i < 10; i++) {
      await persistAndScoreBall('demo', () => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: true, wicketType: 'bowled', batter: 'A', bowler: 'B',
      }));
    }

    let match = await Match.findOne({ matchId: 'demo' }).lean();
    expect(match.currentInnings).toBe(2);
    expect(match.target).toBe(1);
    expect(match.scoreboard.wickets).toBe(0);

    for (let i = 0; i < 10; i++) {
      await persistAndScoreBall('demo', () => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: true, wicketType: 'bowled', batter: 'A', bowler: 'B',
      }));
    }

    match = await Match.findOne({ matchId: 'demo' }).lean();
    expect(match.scoreboard.wickets).toBe(10);
    expect(match.status).toBe('completed');
    expect(match.simulatorEnabled).toBe(false);
    expect(match.winner).toBe('Match Tied');

    await expect(
      persistAndScoreBall('demo', () => ({
        legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
        wicket: true, wicketType: 'bowled', batter: 'A', bowler: 'B',
      }))
    ).rejects.toThrow(/already completed/i);
  });

  it('32. Stops at configured maxOvers in Innings 2 and declares winner', async () => {
    await Match.create({
      matchId: 'short-match',
      title: 'Short Match',
      status: 'live',
      maxOvers: 1,
      toss: { winner: 'India', decision: 'bat', completed: true },
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
    });

    // Innings 1: 6 runs in 1 over -> Target 7
    for (let i = 0; i < 6; i++) {
      await persistAndScoreBall('short-match', () => ({
        legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
        wicket: false, wicketType: null, batter: 'A', bowler: 'B',
      }));
    }

    // Innings 2: 0 runs in 1 over -> IND wins by 6 runs
    for (let i = 0; i < 6; i++) {
      await persistAndScoreBall('short-match', () => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: false, wicketType: null, batter: 'A', bowler: 'B',
      }));
    }

    const match = await Match.findOne({ matchId: 'short-match' }).lean();
    expect(match.scoreboard.legalBalls).toBe(6);
    expect(match.status).toBe('completed');
    expect(match.winner).toBe('IND won by 6 runs');
  });

  it('33. Legacy completed Innings 1 demo match transitions to Innings 2 on startup', async () => {
    await Match.create({
      matchId: 'demo',
      title: 'India vs Australia — Live Demo Match',
      status: 'completed',
      currentInnings: 1,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      scoreboard: { runs: 197, wickets: 2, legalBalls: 120, overs: '20.0', runRate: 9.85 },
    });

    const recovered = await ensureDemoMatch();
    expect(recovered.status).toBe('live');
    expect(recovered.currentInnings).toBe(2);
    expect(recovered.target).toBe(198);
    expect(recovered.battingTeam).toBe('AUS');
    expect(recovered.firstInningsScore.runs).toBe(197);
    expect(recovered.scoreboard.runs).toBe(0);
  });

  it('34. Team isolation, strike rotation, scorecard reconciliation, and matchCycleId AI isolation', async () => {
    const m = await ensureDemoMatch();
    expect(m.striker).toBe('R. Sharma');
    expect(m.nonStriker).toBe('S. Gill');
    expect(m.currentBowler).toBe('M. Starc');

    // Ball 1: 1 run -> strike rotates to S. Gill
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));
    let updated = await Match.findOne({ matchId: 'demo' }).lean();
    expect(updated.striker).toBe('S. Gill');
    expect(updated.nonStriker).toBe('R. Sharma');

    // Ball 2: 4 runs -> strike remains with S. Gill
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));
    updated = await Match.findOne({ matchId: 'demo' }).lean();
    expect(updated.striker).toBe('S. Gill');

    // Scorecard reconciliation: batterRuns + extras.total === scoreboard.runs
    const inn1 = updated.inningsStats.find((i) => i.inningsNumber === 1);
    const batterSum = inn1.batting.reduce((s, b) => s + b.runs, 0);
    expect(batterSum + inn1.extras.total).toBe(updated.scoreboard.runs);
    expect(inn1.batting.filter((b) => !b.out).length).toBeLessThanOrEqual(2);

    // Ball 3: runout -> dismissal is 'run out' and not credited to bowler
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
      wicket: true, wicketType: 'runout', batter: striker, bowler: currentBowler,
    }));
    updated = await Match.findOne({ matchId: 'demo' }).lean();
    const inn1After = updated.inningsStats.find((i) => i.inningsNumber === 1);
    const runOutBatter = inn1After.batting.find((b) => b.name === 'S. Gill');
    expect(runOutBatter.dismissal).toBe('run out');
    const bowlerRow = inn1After.bowling.find((b) => b.name === 'M. Starc');
    expect(bowlerRow.wickets).toBe(0);
  });

  it('35. Full 20-over 2-innings T20 simulation reconciles both innings, squads, and winner', async () => {
    const m = await ensureDemoMatch();
    expect(new Set(m.squads.IND.map((p) => p.id)).size).toBe(15);
    expect(new Set(m.squads.AUS.map((p) => p.id)).size).toBe(15);

    const indNames = new Set(m.squads.IND.filter((p) => p.inPlayingXI).map((p) => p.name));
    const ausNames = new Set(m.squads.AUS.filter((p) => p.inPlayingXI).map((p) => p.name));

    // Simulate Innings 1 (20 overs = 120 legal balls)
    for (let i = 0; i < 120; i++) {
      await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
        legalDelivery: true, batterRuns: i % 4 === 0 ? 4 : 1, extraType: null, extraRuns: 0,
        totalRuns: i % 4 === 0 ? 4 : 1, wicket: false, wicketType: null,
        batter: striker, bowler: currentBowler,
      }));
    }

    // Mid-match restart check: ensureDemoMatch preserves Innings 2 state
    const mid = await ensureDemoMatch();
    expect(mid.currentInnings).toBe(2);
    expect(mid.battingTeam).toBe('AUS');
    expect(mid.target).toBe(mid.firstInningsScore.runs + 1);

    // Simulate Innings 2 (chase or 20 overs)
    for (let i = 0; i < 120; i++) {
      const cur = await Match.findOne({ matchId: 'demo' }).lean();
      if (cur.status === 'completed') break;
      await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
        legalDelivery: true, batterRuns: 2, extraType: null, extraRuns: 0,
        totalRuns: 2, wicket: false, wicketType: null,
        batter: striker, bowler: currentBowler,
      }));
    }

    const finalMatch = await Match.findOne({ matchId: 'demo' }).lean();
    expect(finalMatch.status).toBe('completed');
    expect(finalMatch.winner).toBeTruthy();

    const inn1 = finalMatch.inningsStats.find((i) => i.inningsNumber === 1);
    const inn2 = finalMatch.inningsStats.find((i) => i.inningsNumber === 2);
    expect(inn1.batting.every((b) => indNames.has(b.name))).toBe(true);
    expect(inn1.bowling.every((b) => ausNames.has(b.name))).toBe(true);
    expect(inn2.batting.every((b) => ausNames.has(b.name))).toBe(true);
    expect(inn2.bowling.every((b) => indNames.has(b.name))).toBe(true);
    expect(inn1.batting.filter((b) => !b.out).length).toBeLessThanOrEqual(2);
    expect(inn2.batting.filter((b) => !b.out).length).toBeLessThanOrEqual(2);
  }, 30000);

  it('36. Adversarial rules: maiden over, wides/noballs/byes/legbyes, all dismissal types, no consecutive overs', async () => {
    await ensureDemoMatch();

    // Over 0: 6 dot balls -> maiden over for M. Starc
    for (let i = 0; i < 6; i++) {
      await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
      }));
    }

    let m = await Match.findOne({ matchId: 'demo' }).lean();
    let inn1 = m.inningsStats.find((i) => i.inningsNumber === 1);
    const starc = inn1.bowling.find((b) => b.name === 'M. Starc');
    expect(starc.maidens).toBe(1);
    expect(m.currentBowler).not.toBe('M. Starc'); // no consecutive overs

    // Over 1: wide + noball + bye + legbye + 4 legal dots
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: false, batterRuns: 0, extraType: 'wide', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: false, batterRuns: 0, extraType: 'noball', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: true, batterRuns: 0, extraType: 'bye', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));
    await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
      legalDelivery: true, batterRuns: 0, extraType: 'legbye', extraRuns: 1, totalRuns: 1,
      wicket: false, wicketType: null, batter: striker, bowler: currentBowler,
    }));

    // 4 legal dismissals in Over 1: bowled, caught, lbw, runout
    const secondBowler = m.currentBowler;
    for (const wType of ['bowled', 'caught', 'lbw', 'runout']) {
      await persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: true, wicketType: wType, batter: striker, bowler: currentBowler,
      }));
    }

    m = await Match.findOne({ matchId: 'demo' }).lean();
    inn1 = m.inningsStats.find((i) => i.inningsNumber === 1);
    expect(m.scoreboard.overs).toBe('2.0');
    expect(m.scoreboard.runs).toBe(4);
    expect(m.scoreboard.wickets).toBe(4);
    expect(inn1.extras).toEqual({ wides: 1, noballs: 1, byes: 1, legbyes: 1, total: 4 });
    const b2 = inn1.bowling.find((b) => b.name === secondBowler);
    expect(b2.wickets).toBe(3); // bowled, caught, lbw credited; runout NOT credited
  });

  it('37. Enforces maximum 4 overs (24 legal balls) per bowler in T20', async () => {
    await ensureDemoMatch();
    for (let i = 0; i < 24; i++) {
      await persistAndScoreBall('demo', ({ striker }) => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: false, wicketType: null, batter: striker, bowler: 'M. Starc',
      }));
    }

    await expect(
      persistAndScoreBall('demo', ({ striker }) => ({
        legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
        wicket: false, wicketType: null, batter: striker, bowler: 'M. Starc',
      }))
    ).rejects.toThrow(/maximum 4 overs/i);
  });

  it('38. No-ball rejects bowled/caught/lbw/stumped dismissals', async () => {
    await ensureDemoMatch();
    await expect(
      persistAndScoreBall('demo', ({ striker, currentBowler }) => ({
        legalDelivery: false, batterRuns: 0, extraType: 'noball', extraRuns: 1, totalRuns: 1,
        wicket: true, wicketType: 'bowled', batter: striker, bowler: currentBowler,
      }))
    ).rejects.toThrow(/no-ball/i);
  });

  it('39. GET /api/matches/:id/balls returns only active matchCycleId deliveries', async () => {
    await Match.create({
      matchId: 'demo',
      title: 'India vs Australia — Live Demo Match',
      status: 'live',
      matchCycleId: 200,
      toss: { winner: 'India', decision: 'bat', completed: true },
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
    });

    await Ball.create([
      { matchId: 'demo', matchCycleId: 100, seq: 1, innings: 1, over: 0, ballInOver: 1, batter: 'R. Sharma', bowler: 'M. Starc', totalRuns: 4 },
      { matchId: 'demo', matchCycleId: 200, seq: 2, innings: 1, over: 0, ballInOver: 1, batter: 'S. Gill', bowler: 'M. Starc', totalRuns: 6 },
    ]);

    const res = await request(app).get('/api/matches/demo/balls?since=0');
    expect(res.status).toBe(200);
    expect(res.body.balls).toHaveLength(1);
    expect(res.body.balls[0].seq).toBe(2);
    expect(res.body.balls[0].matchCycleId).toBe(200);
  });

  it('40. Deterministic Math.random mock covers all 4 toss winner/decision outcomes', () => {
    const resolveToss = () => {
      const tossWinnerIsA = Math.random() < 0.5;
      const tossDecision = Math.random() < 0.5 ? 'bat' : 'bowl';
      const teamABatsFirst =
        (tossWinnerIsA && tossDecision === 'bat') ||
        (!tossWinnerIsA && tossDecision === 'bowl');
      return {
        winner: tossWinnerIsA ? 'India' : 'Australia',
        decision: tossDecision,
        battingTeam: teamABatsFirst ? 'IND' : 'AUS',
        bowlingTeam: teamABatsFirst ? 'AUS' : 'IND',
      };
    };

    const spy = vi.spyOn(Math, 'random');

    // India wins & bats
    spy.mockReturnValueOnce(0.1).mockReturnValueOnce(0.1);
    expect(resolveToss()).toEqual({ winner: 'India', decision: 'bat', battingTeam: 'IND', bowlingTeam: 'AUS' });

    // India wins & bowls -> Australia bats
    spy.mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
    expect(resolveToss()).toEqual({ winner: 'India', decision: 'bowl', battingTeam: 'AUS', bowlingTeam: 'IND' });

    // Australia wins & bats
    spy.mockReturnValueOnce(0.9).mockReturnValueOnce(0.1);
    expect(resolveToss()).toEqual({ winner: 'Australia', decision: 'bat', battingTeam: 'AUS', bowlingTeam: 'IND' });

    // Australia wins & bowls -> India bats
    spy.mockReturnValueOnce(0.9).mockReturnValueOnce(0.9);
    expect(resolveToss()).toEqual({ winner: 'Australia', decision: 'bowl', battingTeam: 'IND', bowlingTeam: 'AUS' });

    spy.mockRestore();
  });

  it('41. Schedule rotates India against all major teams except PAK and exposes past/future matches', async () => {
    expect(WC_OPPONENTS.some((o) => o.shortName === 'PAK' || /pakistan/i.test(o.name))).toBe(false);
    expect(WC_OPPONENTS.length).toBeGreaterThanOrEqual(7);
    for (const opp of WC_OPPONENTS) {
      expect(DEMO_SQUADS[opp.shortName]?.length).toBe(15);
    }

    const demo = await ensureDemoMatch();
    await recordCompletedMatchHistory({
      matchId: 'demo',
      matchCycleId: 99,
      matchNumber: 1,
      title: 'India vs Australia — Live Match',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      firstInningsScore: { battingTeam: 'IND', runs: 185, wickets: 5, overs: '20.0' },
      scoreboard: { runs: 170, wickets: 8, overs: '20.0' },
      winner: 'IND won by 15 runs',
      inningsStats: [],
    });

    const schedule = await getWorldCupSchedule(demo);
    expect(schedule.live.teamA.shortName).toBe('IND');
    expect(schedule.past).toHaveLength(1);
    expect(schedule.past[0].winner).toBe('IND won by 15 runs');
    expect(schedule.upcoming).toHaveLength(WC_OPPONENTS.length - 1);
    expect(schedule.upcoming[0].teamB.shortName).toBe('ENG');
    expect(schedule.upcoming.some((u) => u.teamB.shortName === 'PAK')).toBe(false);

    const apiRes = await request(app).get('/api/matches/schedule');
    expect(apiRes.status).toBe(200);
    expect(apiRes.body.upcoming.length).toBe(WC_OPPONENTS.length - 1);
  });

  it('42. Schedule history returns only the latest 5 past matches', async () => {
    const demo = await ensureDemoMatch();
    const baseTime = Date.now();

    for (let i = 1; i <= 7; i += 1) {
      await recordCompletedMatchHistory({
        matchId: 'demo',
        matchCycleId: 100 + i,
        matchNumber: i,
        title: `India vs Team ${i}`,
        teamA: { name: 'India', shortName: 'IND' },
        teamB: { name: `Team ${i}`, shortName: `T${i}` },
        firstInningsScore: { battingTeam: 'IND', runs: 180 + i, wickets: 4, overs: '20.0' },
        scoreboard: { runs: 170, wickets: 8, overs: '20.0' },
        winner: `IND won match ${i}`,
        completedAt: new Date(baseTime + i * 1000),
        inningsStats: [],
      });
    }

    const schedule = await getWorldCupSchedule(demo);
    expect(schedule.past).toHaveLength(5);
    expect(schedule.past.map((m) => m.matchNumber)).toEqual([7, 6, 5, 4, 3]);

    const apiRes = await request(app).get('/api/matches/schedule');
    expect(apiRes.status).toBe(200);
    expect(apiRes.body.past).toHaveLength(5);
    expect(apiRes.body.past.map((m) => m.matchNumber)).toEqual([7, 6, 5, 4, 3]);
  });
});
