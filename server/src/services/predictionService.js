import Prediction from '../models/Prediction.js';
import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { enqueueForMatch } from './scoringService.js';
import { matchHub } from '../websocket/matchHub.js';

const BUCKETS = ['0-5', '6-10', '11+'];

function createHttpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function getPredictionBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function calculatePredictionPoints(predictedBucket, actualBucket) {
  const pIdx = BUCKETS.indexOf(predictedBucket);
  const aIdx = BUCKETS.indexOf(actualBucket);
  if (pIdx === -1 || aIdx === -1) return 0;

  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Determines the next upcoming over that is still open for predictions.
 * An over is locked as soon as its first delivery is persisted.
 */
async function getNextOpenOver(match) {
  const innings = match.currentInnings || 1;
  const cycleId = match.matchCycleId || 1;
  const legalBalls = match.scoreboard?.legalBalls || 0;
  const candidateOver = Math.floor(legalBalls / 6);

  const hasStarted = await Ball.exists({
    matchId: match.matchId,
    matchCycleId: cycleId,
    innings,
    over: candidateOver,
  });

  return hasStarted ? candidateOver + 1 : candidateOver;
}

/**
 * Submits a fan's prediction for the next upcoming over.
 * Serialized per-match with ball persistence to prevent race conditions.
 */
export function submitPrediction({ userId, matchId, innings, over, bucket }) {
  return enqueueForMatch(matchId, async () => {
    const match = await Match.findOne({ matchId }).lean();
    if (!match) {
      throw createHttpError(`Match "${matchId}" not found`, 404);
    }

    if (match.status !== 'live') {
      throw createHttpError('Predictions are only accepted for live matches', 400);
    }

    if (innings !== (match.currentInnings || 1)) {
      throw createHttpError(
        `Predictions are only open for current innings (${match.currentInnings || 1})`,
        400
      );
    }

    const cycleId = match.matchCycleId || 1;
    const nextOpenOver = await getNextOpenOver(match);
    if (over !== nextOpenOver) {
      throw createHttpError(
        `Over ${over} is locked or unavailable. Predictions are currently open for over ${nextOpenOver}.`,
        400
      );
    }

    try {
      const prediction = await Prediction.create({
        userId,
        matchId,
        matchCycleId: cycleId,
        innings,
        over,
        bucket,
        points: 0,
        status: 'pending',
        actualRuns: null,
      });

      return {
        innings: prediction.innings,
        over: prediction.over,
        bucket: prediction.bucket,
        points: prediction.points,
        status: prediction.status,
      };
    } catch (err) {
      if (err.code === 11000) {
        throw createHttpError(
          'You have already submitted a prediction for this over',
          409
        );
      }
      throw err;
    }
  });
}

/**
 * Idempotently scores all pending predictions for a completed over.
 * Uses atomic findOneAndUpdate(status: 'pending') to prevent duplicate points.
 */
export async function scoreCompletedOver(matchId, innings, over, matchCycleId = null) {
  let cycleId = matchCycleId;
  if (cycleId == null) {
    const m = await Match.findOne({ matchId }).select('matchCycleId').lean();
    cycleId = m?.matchCycleId || 1;
  }

  const pending = await Prediction.find({
    matchId,
    matchCycleId: cycleId,
    innings,
    over,
    status: 'pending',
  }).lean();

  if (pending.length === 0) {
    return { scoredCount: 0 };
  }

  const [agg] = await Ball.aggregate([
    { $match: { matchId, matchCycleId: cycleId, innings, over } },
    { $group: { _id: null, totalRuns: { $sum: '$totalRuns' } } },
  ]);

  const actualRuns = agg?.totalRuns ?? 0;
  const actualBucket = getPredictionBucket(actualRuns);

  let scoredCount = 0;
  for (const pred of pending) {
    const points = calculatePredictionPoints(pred.bucket, actualBucket);
    const updated = await Prediction.findOneAndUpdate(
      { _id: pred._id, status: 'pending' },
      {
        $set: {
          status: 'scored',
          actualRuns,
          points,
        },
      },
      { returnDocument: 'after' }
    );

    if (updated) {
      scoredCount += 1;
    }
  }

  if (scoredCount > 0) {
    const leaderboard = await getLeaderboard(matchId);
    matchHub.broadcastLeaderboard(matchId, leaderboard);
  }

  return { scoredCount, actualRuns, actualBucket };
}

/**
 * Recovers and scores any pending predictions for overs that have already completed
 * (e.g., if the server restarted between over completion and scoring).
 */
export async function recoverPendingPredictions(matchId) {
  const match = await Match.findOne({ matchId })
    .select('matchCycleId currentInnings status')
    .lean();

  const pendingOvers = await Prediction.aggregate([
    { $match: { matchId, status: 'pending' } },
    {
      $group: {
        _id: {
          matchCycleId: { $ifNull: ['$matchCycleId', 1] },
          innings: '$innings',
          over: '$over',
        },
      },
    },
  ]);

  let totalScored = 0;
  for (const item of pendingOvers) {
    const { matchCycleId: cycleId, innings, over } = item._id;
    const nextOverStarted = await Ball.exists({
      matchId,
      matchCycleId: cycleId,
      innings,
      over: over + 1,
    });

    const cycleEnded = match && (match.matchCycleId || 1) > cycleId;
    const inningsMoved =
      match &&
      (match.matchCycleId || 1) === cycleId &&
      ((match.currentInnings || 1) > innings || match.status === 'completed');

    if (nextOverStarted || cycleEnded || inningsMoved) {
      const res = await scoreCompletedOver(matchId, innings, over, cycleId);
      totalScored += res.scoredCount;
    }
  }

  return totalScored;
}

export async function getUserPredictions(userId, matchId) {
  const match = await Match.findOne({ matchId }).select('matchId matchCycleId').lean();
  if (!match) {
    throw createHttpError(`Match "${matchId}" not found`, 404);
  }

  return Prediction.find({
    userId,
    matchId,
    matchCycleId: match.matchCycleId || 1,
  })
    .select('innings over bucket actualRuns points status createdAt -_id')
    .sort({ innings: 1, over: 1 })
    .lean();
}

export async function getLeaderboard(matchId) {
  const match = await Match.findOne({ matchId }).select('matchId').lean();
  if (!match) {
    throw createHttpError(`Match "${matchId}" not found`, 404);
  }

  const rows = await Prediction.aggregate([
    { $match: { matchId } },
    {
      $group: {
        _id: '$userId',
        points: { $sum: '$points' },
        correctPredictions: {
          $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] },
        },
        totalPredictions: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correctPredictions: -1, _id: 1 } },
    {
      $lookup: {
        from: 'users',
        localField: '_id',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    {
      $project: {
        _id: 0,
        userId: { $toString: '$_id' },
        name: '$user.name',
        points: 1,
        correctPredictions: 1,
        totalPredictions: 1,
      },
    },
  ]);

  return rows.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}
