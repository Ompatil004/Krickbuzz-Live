import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

import app from '../src/app.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Match from '../src/models/Match.js';
import Ball from '../src/models/Ball.js';
import Prediction from '../src/models/Prediction.js';
import { requireAuth } from '../src/middleware/authMiddleware.js';
import { requireRole } from '../src/middleware/roleMiddleware.js';

let mongoServer;

// Isolated test app for middleware authorization tests
const authTestApp = express();
authTestApp.use(express.json());
authTestApp.get('/admin-only', requireAuth, requireRole('admin'), (req, res) => {
  res.status(200).json({ ok: true, user: req.user });
});

beforeAll(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await Promise.all([
    User.syncIndexes(),
    Match.syncIndexes(),
    Ball.syncIndexes(),
    Prediction.syncIndexes(),
  ]);
}, 120000);

afterAll(async () => {
  await mongoose.disconnect();
  if (mongoServer) {
    await mongoServer.stop();
  }
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Match.deleteMany({}),
    Ball.deleteMany({}),
    Prediction.deleteMany({}),
  ]);
});

describe('Authentication API (/api/auth)', () => {
  const validUser = {
    name: 'Om Patil',
    email: 'Om@Example.com',
    password: 'SecurePassword123',
  };

  it('1. Successful signup creates a fan and returns token + user', async () => {
    const res = await request(app).post('/api/auth/signup').send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Om Patil',
      email: 'om@example.com',
      role: 'fan',
    });
  });

  it('2. Successful login returns token + user', async () => {
    await request(app).post('/api/auth/signup').send(validUser);

    const res = await request(app).post('/api/auth/login').send({
      email: '  OM@EXAMPLE.COM ',
      password: validUser.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTypeOf('string');
    expect(res.body.user).toEqual({
      id: expect.any(String),
      name: 'Om Patil',
      email: 'om@example.com',
      role: 'fan',
    });
  });

  it('3. Duplicate email rejection returns 409', async () => {
    await request(app).post('/api/auth/signup').send(validUser);
    const res = await request(app).post('/api/auth/signup').send(validUser);

    expect(res.status).toBe(409);
    expect(res.body.error.status).toBe(409);
  });

  it('4. Invalid email rejection returns 400', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Om Patil',
      email: 'not-an-email',
      password: 'SecurePassword123',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.status).toBe(400);
  });

  it('5. Weak or invalid password rejection returns 400', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Om Patil',
      email: 'om@example.com',
      password: '123',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.status).toBe(400);
  });

  it('6. Incorrect password rejection returns 401', async () => {
    await request(app).post('/api/auth/signup').send(validUser);

    const res = await request(app).post('/api/auth/login').send({
      email: 'om@example.com',
      password: 'WrongPassword123',
    });

    expect(res.status).toBe(401);
    expect(res.body.error.status).toBe(401);
  });

  it('7. Missing required fields returns 400', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      email: 'om@example.com',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.status).toBe(400);
  });

  it('8. Password hash is stored, not plain text', async () => {
    await request(app).post('/api/auth/signup').send(validUser);
    const stored = await User.findOne({ email: 'om@example.com' }).select('+passwordHash');

    expect(stored.passwordHash).toBeDefined();
    expect(stored.passwordHash).not.toBe(validUser.password);
    expect(await bcrypt.compare(validUser.password, stored.passwordHash)).toBe(true);
  });

  it('9. Password hash never appears in signup or login responses', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send(validUser);
    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'om@example.com',
      password: validUser.password,
    });

    expect(signupRes.body.user.passwordHash).toBeUndefined();
    expect(signupRes.body.user.password).toBeUndefined();
    expect(loginRes.body.user.passwordHash).toBeUndefined();
    expect(loginRes.body.user.password).toBeUndefined();
  });
});

describe('Authorization Middleware (requireAuth & requireRole)', () => {
  it('10. Missing bearer token returns 401', async () => {
    const res = await request(authTestApp).get('/admin-only');
    expect(res.status).toBe(401);
  });

  it('11. Invalid token returns 401', async () => {
    const res = await request(authTestApp)
      .get('/admin-only')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(res.status).toBe(401);
  });

  it('12. Expired token returns 401', async () => {
    const user = await User.create({
      name: 'Expired User',
      email: 'expired@example.com',
      passwordHash: 'hash',
      role: 'admin',
    });

    const expiredToken = jwt.sign(
      { sub: user._id.toString(), role: 'admin' },
      env.JWT_SECRET,
      { expiresIn: '-10s' }
    );

    const res = await request(authTestApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
  });

  it('13. Fan cannot access admin-protected endpoint (403)', async () => {
    const signupRes = await request(app).post('/api/auth/signup').send({
      name: 'Fan User',
      email: 'fan@example.com',
      password: 'SecurePassword123',
    });

    const res = await request(authTestApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${signupRes.body.token}`);
    expect(res.status).toBe(403);
  });

  it('14. Admin can access admin-protected endpoint (200)', async () => {
    const passwordHash = await bcrypt.hash('AdminPassword123', 10);
    const admin = await User.create({
      name: 'Admin User',
      email: 'admin@example.com',
      passwordHash,
      role: 'admin',
    });

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'admin@example.com',
      password: 'AdminPassword123',
    });

    const res = await request(authTestApp)
      .get('/admin-only')
      .set('Authorization', `Bearer ${loginRes.body.token}`);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.user.id).toBe(admin._id.toString());
    expect(res.body.user.role).toBe('admin');
  });

  it('15. Signup cannot create an admin even if role: "admin" is sent', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'Sneaky User',
      email: 'sneaky@example.com',
      password: 'SecurePassword123',
      role: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
  });
});

describe('Database Unique Indexes', () => {
  it('16. Duplicate matchId is rejected', async () => {
    const matchData = {
      matchId: 'demo',
      title: 'India vs Australia',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
    };

    await Match.create(matchData);
    await expect(Match.create(matchData)).rejects.toThrow();
  });

  it('17. Duplicate matchId + seq is rejected', async () => {
    const ballData = {
      matchId: 'demo',
      seq: 1,
      innings: 1,
      over: 0,
      ballInOver: 1,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
    };

    await Ball.create(ballData);
    await expect(Ball.create(ballData)).rejects.toThrow();
  });

  it('18. Duplicate userId + matchId + innings + over prediction is rejected', async () => {
    const userId = new mongoose.Types.ObjectId();
    const predictionData = {
      userId,
      matchId: 'demo',
      innings: 1,
      over: 1,
      bucket: '6-10',
    };

    await Prediction.create(predictionData);
    await expect(Prediction.create(predictionData)).rejects.toThrow();
  });
});
