import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { scoreCompletedOver } from './predictionService.js';

// Per-match promise queue to serialize sequence generation and scoreboard updates
const matchQueues = new Map();

export function calculateOvers(legalBalls) {
  const safeBalls = Math.max(0, legalBalls);
  return `${Math.floor(safeBalls / 6)}.${safeBalls % 6}`;
}

export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return Number((totalRuns / (legalBalls / 6)).toFixed(2));
}

export function applyBallToScoreboard(scoreboard, ball) {
  const runs = (scoreboard?.runs || 0) + ball.totalRuns;
  const wickets = Math.min(10, (scoreboard?.wickets || 0) + (ball.wicket ? 1 : 0));
  const legalBalls = (scoreboard?.legalBalls || 0) + (ball.legalDelivery ? 1 : 0);
  const overs = calculateOvers(legalBalls);
  const runRate = calculateRunRate(runs, legalBalls);

  return {
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
  };
}

export function getNextBallPosition(legalBalls = 0) {
  return {
    over: Math.floor(legalBalls / 6),
    ballInOver: (legalBalls % 6) + 1,
  };
}

export function enqueueForMatch(matchId, task) {
  const previous = matchQueues.get(matchId) || Promise.resolve();
  const next = previous.then(task, task);
  matchQueues.set(matchId, next);
  return next;
}

/**
 * Atomically (via per-match serialized queue) assigns the next `seq`,
 * persists the Ball document, and updates the Match scoreboard.
 * If Ball persistence fails, an error is thrown and nothing is broadcast.
 */
export function persistAndScoreBall(matchId, generateBallFn) {
  return enqueueForMatch(matchId, async () => {
    const match = await Match.findOne({ matchId });
    if (!match) {
      const err = new Error(`Match "${matchId}" not found`);
      err.statusCode = 404;
      throw err;
    }

    const maxBalls = (match.maxOvers || 20) * 6;
    if (
      match.status === 'completed' ||
      (match.scoreboard?.wickets || 0) >= 10 ||
      (match.scoreboard?.legalBalls || 0) >= maxBalls
    ) {
      const err = new Error(`Match "${matchId}" is already completed`);
      err.statusCode = 400;
      throw err;
    }

    const lastBall = await Ball.findOne({ matchId })
      .sort({ seq: -1 })
      .select('seq')
      .lean();

    const nextSeq = (lastBall?.seq || 0) + 1;
    const { over, ballInOver } = getNextBallPosition(match.scoreboard?.legalBalls || 0);

    const outcome = generateBallFn({
      matchId,
      seq: nextSeq,
      innings: match.currentInnings || 1,
      over,
      ballInOver,
    });

    const ball = await Ball.create({
      matchId,
      seq: nextSeq,
      innings: outcome.innings ?? (match.currentInnings || 1),
      over,
      ballInOver,
      legalDelivery: outcome.legalDelivery,
      batterRuns: outcome.batterRuns,
      extraType: outcome.extraType ?? null,
      extraRuns: outcome.extraRuns,
      totalRuns: outcome.totalRuns,
      wicket: outcome.wicket,
      wicketType: outcome.wicketType ?? null,
      batter: outcome.batter,
      bowler: outcome.bowler,
      commentary: null,
      commentaryStatus: 'pending',
    });

    match.scoreboard = applyBallToScoreboard(match.scoreboard, ball);

    if (match.scoreboard.wickets >= 10 || match.scoreboard.legalBalls >= maxBalls) {
      match.status = 'completed';
      match.simulatorEnabled = false;
      console.log(
        `[Scoring] Match "${matchId}" completed (${match.scoreboard.runs}/${match.scoreboard.wickets} in ${match.scoreboard.overs} ov)`
      );
    }

    await match.save();

    // When the first delivery of a new over (over > 0) is persisted, score the previous over
    if (ball.over > 0 && ball.ballInOver === 1) {
      try {
        await scoreCompletedOver(matchId, ball.innings, ball.over - 1);
      } catch (err) {
        console.error(
          `[Scoring] Failed to score over ${ball.over - 1} for match "${matchId}":`,
          err.message
        );
      }
    }

    return { ball, match };
  });
}
