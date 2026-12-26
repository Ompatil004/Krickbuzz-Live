import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { simulateSingleBall } from '../simulator/ballSimulator.js';
import { matchHub } from '../websocket/matchHub.js';
import { getWorldCupSchedule } from '../services/matchInitService.js';

export async function listMatches(_req, res, next) {
  try {
    const matches = await Match.find({}).sort({ createdAt: 1 }).lean();
    const demo = matches.find((m) => m.matchId === 'demo') || matches[0] || null;
    const schedule = await getWorldCupSchedule(demo);
    return res.status(200).json({ matches, schedule });
  } catch (err) {
    return next(err);
  }
}

export async function getSchedule(_req, res, next) {
  try {
    const demo = await Match.findOne({ matchId: 'demo' }).lean();
    const schedule = await getWorldCupSchedule(demo);
    return res.status(200).json(schedule);
  } catch (err) {
    return next(err);
  }
}

export async function getMatchById(req, res, next) {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({
        error: { message: `Match "${req.params.id}" not found`, status: 404 },
      });
    }
    return res.status(200).json({ match });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchBalls(req, res, next) {
  try {
    const sinceRaw = req.query.since ?? '0';
    const since = Number(sinceRaw);

    if (!Number.isInteger(since) || since < 0 || String(sinceRaw).trim() === '') {
      return res.status(400).json({
        error: {
          message: 'Query parameter "since" must be a non-negative integer',
          status: 400,
        },
      });
    }

    const match = await Match.findOne({ matchId: req.params.id })
      .select('matchId matchCycleId')
      .lean();
    if (!match) {
      return res.status(404).json({
        error: { message: `Match "${req.params.id}" not found`, status: 404 },
      });
    }

    const balls = await Ball.find({
      matchId: req.params.id,
      matchCycleId: match.matchCycleId || 1,
      seq: { $gt: since },
    })
      .sort({ seq: 1 })
      .lean();

    return res.status(200).json({ balls });
  } catch (err) {
    return next(err);
  }
}

export async function simulateMatchBall(req, res, next) {
  try {
    const { ball, match } = await simulateSingleBall(req.params.id, (persistedBall, updatedMatch) => {
      matchHub.broadcastBall(persistedBall, updatedMatch);
    });

    return res.status(201).json({ ball, scoreboard: match.scoreboard });
  } catch (err) {
    return next(err);
  }
}
