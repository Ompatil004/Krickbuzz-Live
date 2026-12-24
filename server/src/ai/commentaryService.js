import Ball from '../models/Ball.js';
import { geminiService } from './geminiService.js';
import { matchHub } from '../websocket/matchHub.js';

const COMMENTARY_SYSTEM_PROMPT = `You are a professional cricket commentator.

Write exactly one concise, natural commentary line based only on the supplied delivery data.

Never invent:
- Match statistics
- Player records
- Player emotions
- Match situations not present in the input
- Historical achievements
- Unprovided information

Do not change the actual delivery outcome.

Keep commentary exciting, natural and under 25 words.

Return only the commentary sentence.`;

function buildBallFactsPayload(ball) {
  return JSON.stringify({
    batter: ball.batter,
    bowler: ball.bowler,
    batterRuns: ball.batterRuns,
    extraType: ball.extraType ?? null,
    extraRuns: ball.extraRuns,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    wicketType: ball.wicketType ?? null,
    over: ball.over,
    ballInOver: ball.ballInOver,
    innings: ball.innings,
  });
}

/**
 * Determines whether a delivery is a key moment worthy of AI commentary.
 * Selective generation (wickets, boundaries, end of over) preserves free-tier quota.
 */
export function isKeyMoment(ball) {
  return Boolean(
    ball.wicket ||
      ball.batterRuns === 4 ||
      ball.batterRuns === 6 ||
      ball.ballInOver === 6
  );
}

/**
 * Asynchronously generates and persists one-line AI commentary for key deliveries,
 * then broadcasts `commentary:update` via WebSocket.
 * Never blocks live ball delivery or throws unhandled errors.
 */
const inFlightCommentary = new Set();

export async function generateCommentaryForBall(ball, { force = false } = {}) {
  const key = `${ball.matchId}:${ball.seq}`;
  if (inFlightCommentary.has(key)) {
    return null;
  }
  inFlightCommentary.add(key);

  try {
    if (!force && !isKeyMoment(ball)) {
      await Ball.updateOne(
        { _id: ball._id, commentaryStatus: 'pending' },
        { $set: { commentaryStatus: 'fallback' } }
      );
      return null;
    }

    // Atomically claim the ball to prevent duplicate commentary generation
    const claimed = await Ball.findOneAndUpdate(
      {
        _id: ball._id,
        commentaryStatus: { $in: ['pending', 'failed'] },
      },
      { $set: { commentaryStatus: 'processing' } },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      return null;
    }

    const commentary = await geminiService.generateText({
      systemPrompt: COMMENTARY_SYSTEM_PROMPT,
      userPrompt: `Delivery data:\n${buildBallFactsPayload(claimed)}`,
    });

    await Ball.updateOne(
      { _id: claimed._id },
      {
        $set: {
          commentary,
          commentaryStatus: 'generated',
        },
      }
    );

    matchHub.broadcastCommentary(claimed.matchId, claimed.seq, commentary);
    return commentary;
  } catch (err) {
    const isThrottled =
      err.message?.includes('rate limit') ||
      err.message?.includes('circuit breaker') ||
      err.message?.includes('Empty response');
    if (!isThrottled) {
      console.error(
        `[Commentary] Failed for match "${ball.matchId}" seq ${ball.seq}:`,
        err.message
      );
    }
    await Ball.updateOne(
      { _id: ball._id, commentaryStatus: 'processing' },
      { $set: { commentaryStatus: 'failed' } }
    ).catch(() => {});
    return null;
  } finally {
    inFlightCommentary.delete(key);
  }
}

/**
 * Recovers pending/processing/failed commentary jobs on startup.
 */
export async function recoverPendingCommentary(matchId, limit = 2) {
  const pendingBalls = await Ball.find({
    matchId,
    commentaryStatus: { $in: ['pending', 'processing', 'failed'] },
  })
    .sort({ seq: 1 })
    .limit(limit)
    .lean();

  for (const ball of pendingBalls) {
    if (ball.commentaryStatus === 'processing') {
      await Ball.updateOne(
        { _id: ball._id },
        { $set: { commentaryStatus: 'pending' } }
      );
    }
    // Fire asynchronously without blocking startup
    generateCommentaryForBall(ball);
  }

  return pendingBalls.length;
}
