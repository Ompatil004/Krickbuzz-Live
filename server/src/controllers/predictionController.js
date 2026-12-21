import { createPredictionSchema } from '../validators/predictionValidators.js';
import {
  submitPrediction,
  getUserPredictions,
  getLeaderboard,
} from '../services/predictionService.js';

export async function createPrediction(req, res, next) {
  try {
    const parsed = createPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          message: parsed.error.issues[0]?.message || 'Validation failed',
          status: 400,
          details: parsed.error.issues.map((i) => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        },
      });
    }

    const prediction = await submitPrediction({
      userId: req.user.id,
      matchId: req.params.id,
      innings: parsed.data.innings,
      over: parsed.data.over,
      bucket: parsed.data.bucket,
    });

    return res.status(201).json({
      message: 'Prediction submitted successfully',
      prediction,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMyPredictions(req, res, next) {
  try {
    const predictions = await getUserPredictions(req.user.id, req.params.id);
    return res.status(200).json({
      matchId: req.params.id,
      predictions,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMatchLeaderboard(req, res, next) {
  try {
    const leaderboard = await getLeaderboard(req.params.id);
    return res.status(200).json({
      matchId: req.params.id,
      leaderboard,
    });
  } catch (err) {
    return next(err);
  }
}
