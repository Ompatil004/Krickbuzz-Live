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
 * Asynchronously generates and persists one-line AI commentary for a ball,
 * then broadcasts `commentary:update` via WebSocket.
 * Never blocks live ball delivery or throws unhandled errors.
 */
export async function generateCommentaryForBall(ball) {
  try {
    // Atomically claim the ball to prevent duplicate commentary generation
    const claimed = await Ball.findOneAndUpdate(
      {
        _id: ball._id,
        commentaryStatus: { $in: ['pending', 'failed'] },
      },
      { $set: { commentaryStatus: 'processing' } },
      { new: true }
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
    console.error(
      `[Commentary] Failed for match "${ball.matchId}" seq ${ball.seq}:`,
      err.message
    );
    await Ball.updateOne(
      { _id: ball._id, commentaryStatus: 'processing' },
      { $set: { commentaryStatus: 'failed' } }
    ).catch(() => {});
    return null;
  }
}

/**
 * Recovers pending/processing/failed commentary jobs on startup.
 */
export async function recoverPendingCommentary(matchId, limit = 20) {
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
