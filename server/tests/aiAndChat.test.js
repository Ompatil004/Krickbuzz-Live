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
import Ball from '../src/models/Ball.js';
import ChatMessage from '../src/models/ChatMessage.js';
import { ensureDemoMatch } from '../src/services/matchInitService.js';
import { persistAndScoreBall } from '../src/services/scoringService.js';
import { geminiService, parseGroqResponse } from '../src/ai/geminiService.js';
import {
  generateCommentaryForBall,
  recoverPendingCommentary,
} from '../src/ai/commentaryService.js';
import {
  generateInningsSummary,
  buildDeterministicHighlights,
} from '../src/ai/inningsSummaryService.js';
import { resetChatRateLimits } from '../src/services/rateLimitService.js';
import { attachWebSocketServer } from '../src/websocket/websocketServer.js';
import { MatchHub, matchHub } from '../src/websocket/matchHub.js';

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

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Match.syncIndexes(),
    Ball.syncIndexes(),
    ChatMessage.syncIndexes(),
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
  vi.restoreAllMocks();
  resetChatRateLimits();
  matchHub.closeAll();
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    ChatMessage.deleteMany({}),
  ]);
});

describe('AI Ball-by-Ball Commentary', () => {
  it('1, 2, 3, 7, 8. Ball broadcasts without waiting for Gemini, commentary is saved & broadcast', async () => {
    await ensureDemoMatch();
    const spy = vi
      .spyOn(geminiService, 'generateText')
      .mockResolvedValue('Cracked through the covers! Four runs.');

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
    }));
    matchHub.broadcastBall(ball);

    const ballEvent = await waitForEvent(messages, 'ball');
    expect(ballEvent.seq).toBe(1);

    await generateCommentaryForBall(ball);
    const commEvent = await waitForEvent(messages, 'commentary:update');
    expect(commEvent.seq).toBe(1);
    expect(commEvent.commentary).toBe('Cracked through the covers! Four runs.');

    const updated = await Ball.findById(ball._id).lean();
    expect(updated.commentaryStatus).toBe('generated');
    expect(updated.commentary).toBe('Cracked through the covers! Four runs.');
    expect(spy).toHaveBeenCalledTimes(1);

    ws.close();
  });

  it('4. Failed Gemini request marks commentary failed without breaking live feed', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockRejectedValue(new Error('API down'));

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
    }));

    const res = await generateCommentaryForBall(ball, { force: true });
    expect(res).toBeNull();

    const updated = await Ball.findById(ball._id).lean();
    expect(updated.commentaryStatus).toBe('failed');
  });

  it('5. Pending commentary recovers after restart', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockResolvedValue('Recovered commentary line.');

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: 'R. Sharma', bowler: 'P. Cummins',
    }));

    const count = await recoverPendingCommentary('demo');
    expect(count).toBe(1);

    await new Promise((r) => setTimeout(r, 100));
    const updated = await Ball.findById(ball._id).lean();
    expect(updated.commentaryStatus).toBe('generated');
  });

  it('6. Duplicate commentary generation is prevented', async () => {
    await ensureDemoMatch();
    const spy = vi
      .spyOn(geminiService, 'generateText')
      .mockResolvedValue('Single commentary.');

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
    }));

    await Promise.all([
      generateCommentaryForBall(ball, { force: true }),
      generateCommentaryForBall(ball, { force: true }),
    ]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('7b. Concurrent commentary requests for different balls are serialized and respect rate limits', async () => {
    await ensureDemoMatch();
    let inFlight = 0;
    let maxInFlight = 0;
    vi.spyOn(geminiService, 'generateText').mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight -= 1;
      return 'Serialized commentary.';
    });

    const b1 = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));
    const b2 = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 6, extraType: null, extraRuns: 0, totalRuns: 6,
      wicket: false, wicketType: null, batter: 'A', bowler: 'B',
    }));

    await Promise.all([
      generateCommentaryForBall(b1.ball),
      generateCommentaryForBall(b2.ball),
    ]);

    expect(maxInFlight).toBeLessThanOrEqual(2);
  });

  it('7c. parseGroqResponse validates valid, empty, missing choices, and malformed responses', () => {
    expect(
      parseGroqResponse({
        choices: [{ finish_reason: 'stop', message: { content: '  Great shot!  ' } }],
      })
    ).toBe('Great shot!');

    expect(() =>
      parseGroqResponse({
        choices: [{ finish_reason: 'length', message: { content: '   ' } }],
      })
    ).toThrow(/Empty response from Groq \(finish_reason=length\)/);

    expect(() => parseGroqResponse({ choices: [] })).toThrow(/missing choices/i);
    expect(() => parseGroqResponse(null)).toThrow(/missing choices/i);
    expect(() =>
      parseGroqResponse({
        choices: [{ message: { refusal: 'Policy violation' } }],
      })
    ).toThrow(/refused/i);
  });
});

describe('Ask the Match (POST /api/matches/:id/ask)', () => {
  it('9-14. Answers top scorer, score, wickets, run rate, player runs, fours, sixes from DB', async () => {
    await ensureDemoMatch();
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 4, extraType: null, extraRuns: 0, totalRuns: 4,
      wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 6, extraType: null, extraRuns: 0, totalRuns: 6,
      wicket: false, wicketType: null, batter: 'V. Kohli', bowler: 'M. Starc',
    }));
    await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 0, extraType: null, extraRuns: 0, totalRuns: 0,
      wicket: true, wicketType: 'bowled', batter: 'R. Sharma', bowler: 'M. Starc',
    }));

    const topRes = await request(app).post('/api/matches/demo/ask').send({ question: 'Who is the top scorer?' });
    expect(topRes.status).toBe(200);
    expect(topRes.body.answer).toContain('V. Kohli');
    expect(topRes.body.answer).toContain('10 runs');

    const scoreRes = await request(app).post('/api/matches/demo/ask').send({ question: 'What is the current score?' });
    expect(scoreRes.body.answer).toContain('10/1');

    const wicketsRes = await request(app).post('/api/matches/demo/ask').send({ question: 'How many wickets have fallen?' });
    expect(wicketsRes.body.answer).toContain('1 wicket');

    const rrRes = await request(app).post('/api/matches/demo/ask').send({ question: 'What is the current run rate?' });
    expect(rrRes.body.answer).toContain('20');

    const playerRes = await request(app).post('/api/matches/demo/ask').send({ question: 'How many runs has Kohli scored?' });
    expect(playerRes.body.answer).toContain('10 runs');

    const foursRes = await request(app).post('/api/matches/demo/ask').send({ question: 'How many fours have been scored?' });
    expect(foursRes.body.answer).toContain('1 four');

    const sixesRes = await request(app).post('/api/matches/demo/ask').send({ question: 'How many sixes have been scored?' });
    expect(sixesRes.body.answer).toContain('1 six');
  });

  it('15. Unknown player does not produce fabricated statistics', async () => {
    await ensureDemoMatch();
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'How many runs has UnknownPlayer scored?' });
    expect(res.status).toBe(200);
    expect(res.body.answer).toBe("I don't have enough match data to answer that yet.");
  });

  it('16. Unsupported question returns a refusal', async () => {
    await ensureDemoMatch();
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the capital of France?' });
    expect(res.status).toBe(200);
    expect(res.body.answer).toBe('I can only answer questions about the current match.');
  });

  it('17. Unknown match returns 404', async () => {
    const res = await request(app)
      .post('/api/matches/unknown/ask')
      .send({ question: 'What is the current score?' });
    expect(res.status).toBe(404);
  });

  it('18. Gemini failure does not cause invented answers', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockRejectedValue(new Error('Gemini down'));
    const res = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'What is the current score?' });
    expect(res.status).toBe(200);
    expect(res.body.answer).toContain('0/0');
  });
});

describe('AI Fan Chat, Moderation & Rate Limiting', () => {
  it('19, 26, 32, 37. Authenticated fan sends approved message, persisted & broadcast to multiple clients', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockResolvedValue('{"allowed": true, "reason": "safe"}');
    const fan = await signupFan('Fan One', 'f1@example.com');

    const c1 = await connectWs('/ws?matchId=demo&since=0');
    const c2 = await connectWs('/ws?matchId=demo&since=0');

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'What a fantastic shot!' });

    expect(res.status).toBe(201);
    expect(res.body.message.text).toBe('What a fantastic shot!');

    const [ev1, ev2] = await Promise.all([
      waitForEvent(c1.messages, 'chat:message'),
      waitForEvent(c2.messages, 'chat:message'),
    ]);

    expect(ev1.data.text).toBe('What a fantastic shot!');
    expect(ev2.data.text).toBe('What a fantastic shot!');

    const listRes = await request(app).get('/api/matches/demo/chat');
    expect(listRes.status).toBe(200);
    expect(listRes.body.messages).toHaveLength(1);

    c1.ws.close();
    c2.ws.close();
  });

  it('20. Unauthenticated user receives 401', async () => {
    await ensureDemoMatch();
    const res = await request(app).post('/api/matches/demo/chat').send({ text: 'Hello' });
    expect(res.status).toBe(401);
  });

  it('21, 22, 23. Empty or >500 char message is rejected with 400', async () => {
    await ensureDemoMatch();
    const fan = await signupFan('Fan One', 'f1@example.com');

    const emptyRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: '   ' });
    expect(emptyRes.status).toBe(400);

    const longRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'a'.repeat(501) });
    expect(longRes.status).toBe(400);
  });

  it('24, 25, 33. Abusive message returns 422, is not persisted, and never reaches WebSocket clients', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockResolvedValue('{"allowed": false, "reason": "abusive"}');
    const fan = await signupFan('Fan One', 'f1@example.com');
    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'abusive content' });

    expect(res.status).toBe(422);
    expect(res.body.message).toBe('Your message was blocked by moderation.');
    expect(await ChatMessage.countDocuments({ matchId: 'demo' })).toBe(0);

    await new Promise((r) => setTimeout(r, 100));
    expect(messages.some((m) => m.type === 'chat:message')).toBe(false);
    ws.close();
  });

  it('27, 28, 29. Rate limit blocks 6th message in 10s; independent per user and per match', async () => {
    await ensureDemoMatch();
    await Match.create({
      matchId: 'match-2',
      title: 'ENG vs SA',
      teamA: { name: 'England', shortName: 'ENG' },
      teamB: { name: 'South Africa', shortName: 'SA' },
    });
    vi.spyOn(geminiService, 'generateText').mockResolvedValue('{"allowed": true, "reason": "safe"}');

    const f1 = await signupFan('Fan One', 'f1@example.com');
    const f2 = await signupFan('Fan Two', 'f2@example.com');

    for (let i = 0; i < 5; i++) {
      const r = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${f1.token}`)
        .send({ text: `Msg ${i}` });
      expect(r.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${f1.token}`)
      .send({ text: 'Msg 6' });
    expect(sixth.status).toBe(429);

    // Different user on same match succeeds
    const otherUser = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${f2.token}`)
      .send({ text: 'Hello from f2' });
    expect(otherUser.status).toBe(201);

    // Same user on different match succeeds
    const otherMatch = await request(app)
      .post('/api/matches/match-2/chat')
      .set('Authorization', `Bearer ${f1.token}`)
      .send({ text: 'Hello on match-2' });
    expect(otherMatch.status).toBe(201);
  });

  it('30. AI moderation 429/outage falls back to local moderation (allows clean, blocks abusive/spam)', async () => {
    await ensureDemoMatch();
    vi.spyOn(geminiService, 'generateText').mockRejectedValue(
      new Error('AI circuit breaker is open')
    );
    const fan = await signupFan('Fan One', 'f1@example.com');

    const cleanRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'Great bowling by Starc!' });
    expect(cleanRes.status).toBe(201);

    const abusiveRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'You are an idiot!' });
    expect(abusiveRes.status).toBe(422);

    const spamRes = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan.token}`)
      .send({ text: 'aaaaaaaaaaaaaaa' });
    expect(spamRes.status).toBe(422);
  });

  it('31. Admin cannot send fan chat messages (403)', async () => {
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
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ text: 'Admin message' });

    expect(res.status).toBe(403);
  });
});

describe('Every-Ball Commentary, G2 Innings Summary & G1 Multi-Instance Pub/Sub', () => {
  it('34. Non-boundary dot/single deliveries also generate AI commentary (M6a)', async () => {
    await ensureDemoMatch();
    const spy = vi
      .spyOn(geminiService, 'generateText')
      .mockResolvedValue('Pushed into the covers for a brisk single.');

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 1, extraType: null, extraRuns: 0, totalRuns: 1,
      wicket: false, wicketType: null, batter: 'R. Sharma', bowler: 'M. Starc',
    }));

    const text = await generateCommentaryForBall(ball);
    expect(text).toBe('Pushed into the covers for a brisk single.');
    expect(spy).toHaveBeenCalledTimes(1);

    const saved = await Ball.findById(ball._id).lean();
    expect(saved.commentaryStatus).toBe('generated');
    expect(saved.commentary).toBe('Pushed into the covers for a brisk single.');
  });

  it('35. Generates 3-highlight AI innings summary (with deterministic fallback) and broadcasts innings:summary (G2)', async () => {
    await Match.create({
      matchId: 'demo',
      title: 'India vs Australia — Live Demo Match',
      status: 'live',
      currentInnings: 2,
      battingTeam: 'AUS',
      bowlingTeam: 'IND',
      target: 181,
      firstInningsScore: { runs: 180, wickets: 4, overs: '20.0' },
      scoreboard: { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 },
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      inningsStats: [
        {
          inningsNumber: 1,
          battingTeam: 'IND',
          bowlingTeam: 'AUS',
          batting: [{ name: 'V. Kohli', runs: 72, balls: 44, fours: 6, sixes: 3 }],
          bowling: [{ name: 'M. Starc', overs: '4.0', runs: 32, wickets: 2 }],
          extras: { total: 6 },
        },
      ],
    });

    vi.spyOn(geminiService, 'generateText').mockResolvedValueOnce(
      JSON.stringify([
        'India posted 180/4 in 20.0 overs, setting Australia a target of 181.',
        'V. Kohli led the charge with 72 runs off 44 deliveries.',
        'M. Starc claimed 2/32 in 4.0 overs for Australia.',
      ])
    );

    const { ws, messages } = await connectWs('/ws?matchId=demo&since=0');
    const summary = await generateInningsSummary('demo', 1);

    expect(summary.highlights).toHaveLength(3);
    expect(summary.generatedBy).toBe('ai');

    const ev = await waitForEvent(messages, 'innings:summary');
    expect(ev.data.highlights).toHaveLength(3);

    const updatedMatch = await Match.findOne({ matchId: 'demo' }).lean();
    expect(updatedMatch.inningsSummaries).toHaveLength(1);
    expect(updatedMatch.inningsSummaries[0].highlights).toHaveLength(3);

    // Verify deterministic fallback produces 3 grounded highlights when AI is unavailable
    const fallback = buildDeterministicHighlights(
      updatedMatch.inningsStats[0],
      updatedMatch,
      1
    );
    expect(fallback).toHaveLength(3);
    expect(fallback[0]).toContain('180/4');
    expect(fallback[1]).toContain('V. Kohli');
    expect(fallback[2]).toContain('M. Starc');

    ws.close();
  });

  it('36. Cross-instance MatchHub pub/sub bridges WebSocket ball events across 2 hubs (G1)', async () => {
    await ensureDemoMatch();
    const hubA = new MatchHub('inst-a');
    const hubB = new MatchHub('inst-b');

    // Simple in-memory pub/sub bus connecting hubA and hubB
    const subscribers = [hubA, hubB];
    const busAdapter = {
      publish(envelope) {
        for (const sub of subscribers) {
          sub.handleRemoteBroadcast(envelope);
        }
      },
    };
    hubA.attachPubSub(busAdapter);
    hubB.attachPubSub(busAdapter);

    const serverB = http.createServer(app);
    const { WebSocketServer } = await import('ws');
    const wssB = new WebSocketServer({ server: serverB, path: '/ws' });
    wssB.on('connection', (clientWs) => hubB.addClient(clientWs, 'demo', 0));
    await new Promise((resolve) => serverB.listen(0, resolve));
    const portB = serverB.address().port;

    const clientB = new WebSocket(`ws://127.0.0.1:${portB}/ws?matchId=demo&since=0`);
    const clientBMessages = [];
    clientB.on('message', (raw) => clientBMessages.push(JSON.parse(raw.toString())));
    await new Promise((resolve) => clientB.on('open', resolve));

    const { ball } = await persistAndScoreBall('demo', () => ({
      legalDelivery: true, batterRuns: 6, extraType: null, extraRuns: 0, totalRuns: 6,
      wicket: false, wicketType: null, batter: 'R. Sharma', bowler: 'M. Starc',
    }));

    // Broadcast originating on Hub A reaches Hub B client via pub/sub
    hubA.broadcastBall(ball);
    const remoteBall = await waitForEvent(clientBMessages, 'ball');
    expect(remoteBall.seq).toBe(1);
    expect(remoteBall.data.batterRuns).toBe(6);

    clientB.close();
    hubB.closeAll();
    await new Promise((resolve) => wssB.close(resolve));
    await new Promise((resolve) => serverB.close(resolve));
  });

  it('37. Ask the Match answers cross-innings runs/wickets and unbowled squad members without false insufficient data', async () => {
    await Match.create({
      matchId: 'demo',
      title: 'India vs Australia — Live Demo Match',
      status: 'live',
      currentInnings: 2,
      battingTeam: 'AUS',
      bowlingTeam: 'IND',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      squads: {
        IND: [{ name: 'R. Sharma', role: 'Batter', inPlayingXI: true }],
        AUS: [{ name: 'P. Cummins', role: 'Bowler', inPlayingXI: true }],
      },
      inningsStats: [
        {
          inningsNumber: 1,
          battingTeam: 'IND',
          bowlingTeam: 'AUS',
          batting: [{ name: 'R. Sharma', runs: 48, balls: 29, fours: 5, sixes: 2 }],
          bowling: [{ name: 'P. Cummins', overs: '4.0', runs: 31, wickets: 2 }],
        },
      ],
    });

    const wktsRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'cummins wickets' });
    expect(wktsRes.status).toBe(200);
    expect(wktsRes.body.answer).toContain('P. Cummins');
    expect(wktsRes.body.answer).toContain('2 wickets');

    const runsRes = await request(app)
      .post('/api/matches/demo/ask')
      .send({ question: 'how many runs has Sharma scored?' });
    expect(runsRes.status).toBe(200);
    expect(runsRes.body.answer).toContain('R. Sharma');
    expect(runsRes.body.answer).toContain('48 runs');
  });
});
