import crypto from 'node:crypto';
import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { persistAndScoreBall } from '../services/scoringService.js';
import { generateBallOutcome } from './ballGenerator.js';
import { generateCommentaryForBall } from '../ai/commentaryService.js';
import { generateInningsSummary } from '../ai/inningsSummaryService.js';
import { matchHub } from '../websocket/matchHub.js';
import {
  WC_OPPONENTS,
  getMatchSquads,
  getOpponentByIndex,
  getSquadForTeam,
} from './squads.js';
import {
  getWorldCupSchedule,
  recordCompletedMatchHistory,
} from '../services/matchInitService.js';

const DEFAULT_INTERVAL_MS = 2400;
const activeSimulators = new Map();
const ENV_PREFIX = process.env.NODE_ENV === 'production' ? 'prod' : 'dev';
const INSTANCE_ID = `${ENV_PREFIX}-${crypto.randomUUID().slice(0, 8)}`;

/**
 * Generates, persists, scores, and optionally broadcasts one simulated delivery.
 */
export async function simulateSingleBall(
  matchId,
  onBallGenerated,
  { skipAiWhenIdle = false } = {}
) {
  const { ball, match, endedInningsNumber } = await persistAndScoreBall(
    matchId,
    ({ over, striker, currentBowler }) =>
      generateBallOutcome({ over, batter: striker, bowler: currentBowler })
  );

  if (onBallGenerated) {
    onBallGenerated(ball, match);
  }

  // Trigger AI commentary asynchronously without wasting daily quota when no live clients are watching
  const hasWatchers = matchHub.getClientCount(matchId) > 0;
  if (!skipAiWhenIdle || process.env.NODE_ENV === 'test' || hasWatchers) {
    generateCommentaryForBall(ball);
  }

  if (endedInningsNumber && process.env.NODE_ENV !== 'test') {
    const snapshot = match.toObject ? match.toObject() : match;
    generateInningsSummary(matchId, endedInningsNumber, snapshot).catch(() => {});
  }

  return { ball, match, endedInningsNumber };
}

/**
 * Starts a serialized async simulator loop for a match.
 * Ensures only one simulator instance runs per matchId in this process.
 */
export async function startSimulator(
  matchId,
  { intervalMs = DEFAULT_INTERVAL_MS, onBallGenerated } = {}
) {
  if (activeSimulators.has(matchId)) {
    return activeSimulators.get(matchId);
  }

  const match = await Match.findOne({ matchId }).lean();
  const maxBalls = (match?.maxOvers || 20) * 6;
  if (
    !match ||
    match.status === 'completed' ||
    (match.scoreboard?.wickets || 0) >= 10 ||
    (match.scoreboard?.legalBalls || 0) >= maxBalls
  ) {
    console.log(`[Simulator:${matchId}] Not starting: match is already completed or missing`);
    return null;
  }

  const state = {
    running: true,
    timerId: null,
    lastBroadcastSeq: match.lastSeq || 0,
  };

  activeSimulators.set(matchId, state);

  async function syncExternalBalls() {
    if (!onBallGenerated) return;
    const latestMatch = await Match.findOne({ matchId }).lean();
    if (!latestMatch) return;
    if ((latestMatch.lastSeq || 0) > state.lastBroadcastSeq) {
      const missed = await Ball.find({
        matchId,
        seq: { $gt: state.lastBroadcastSeq },
      })
        .sort({ seq: 1 })
        .lean();
      for (let i = 0; i < missed.length; i += 1) {
        const b = missed[i];
        onBallGenerated(b, i === missed.length - 1 ? latestMatch : null);
        state.lastBroadcastSeq = Math.max(state.lastBroadcastSeq, b.seq);
      }
    }
  }

  async function tick() {
    if (!state.running) return;
    const tickStartedAt = Date.now();

    try {
      // Atomic distributed lease + cooldown so multiple processes never double-bowl into the same Atlas DB
      const now = new Date();
      const leaseMs = Math.max(10000, intervalMs * 4);
      const minGapMs =
        intervalMs < 1000 ? Math.max(0, Math.floor(intervalMs * 0.7)) : Math.max(500, intervalMs - 900);
      const cooldownCutoff = new Date(now.getTime() - minGapMs);

      const ownerFilter =
        ENV_PREFIX === 'production'
          ? [
              { simulatorOwner: INSTANCE_ID },
              { simulatorOwner: null },
              { simulatorOwner: { $not: /^prod-/ } },
              { simulatorLeaseUntil: { $lte: now } },
            ]
          : [
              { simulatorOwner: INSTANCE_ID },
              { simulatorOwner: null },
              { simulatorLeaseUntil: null },
              { simulatorLeaseUntil: { $lte: now } },
            ];

      const claimed = await Match.findOneAndUpdate(
        {
          matchId,
          status: 'live',
          $and: [
            { $or: ownerFilter },
            { $or: [{ lastSimulatedAt: null }, { lastSimulatedAt: { $lte: cooldownCutoff } }] },
          ],
        },
        {
          $set: {
            simulatorOwner: INSTANCE_ID,
            simulatorLeaseUntil: new Date(now.getTime() + leaseMs),
            lastSimulatedAt: now,
          },
        },
        { returnDocument: 'after' }
      ).lean();

      if (!claimed) {
        await syncExternalBalls();
        if (state.running) {
          const delay = Math.max(150, intervalMs - (Date.now() - tickStartedAt));
          state.timerId = setTimeout(tick, delay);
        }
        return;
      }

      const { ball, match: updatedMatch } = await simulateSingleBall(matchId, onBallGenerated, {
        skipAiWhenIdle: true,
      });
      state.lastBroadcastSeq = Math.max(state.lastBroadcastSeq, ball.seq);
      if (updatedMatch.status === 'completed') {
        if (matchId === 'demo') {
          if (process.env.NODE_ENV !== 'test') {
            await recordCompletedMatchHistory(
              updatedMatch.toObject ? updatedMatch.toObject() : updatedMatch
            );
          }

          // Advance to the next India vs World Cup opponent (all major teams except PAK)
          const nextScheduleIndex =
            ((updatedMatch.scheduleIndex ?? 0) + 1) % WC_OPPONENTS.length;
          const nextOpp = getOpponentByIndex(nextScheduleIndex);
          const nextMatchNumber = (updatedMatch.matchNumber || 1) + 1;
          const teamAShort = 'IND';
          const teamAName = 'India';
          const teamBShort = nextOpp.shortName;
          const teamBName = nextOpp.name;
          const nextSquads = getMatchSquads(teamAShort, teamBShort);

          const tossWinnerIsA = Math.random() < 0.5;
          const tossDecision = Math.random() < 0.5 ? 'bat' : 'bowl';
          const teamABatsFirst =
            (tossWinnerIsA && tossDecision === 'bat') ||
            (!tossWinnerIsA && tossDecision === 'bowl');
          const nextBattingTeam = teamABatsFirst ? teamAShort : teamBShort;
          const nextBowlingTeam = teamABatsFirst ? teamBShort : teamAShort;
          const battingSquad = nextSquads[nextBattingTeam] || getSquadForTeam(nextBattingTeam);
          const bowlingSquad = nextSquads[nextBowlingTeam] || getSquadForTeam(nextBowlingTeam);
          const nextStriker = battingSquad[0]?.name || 'R. Sharma';
          const nextNonStriker = battingSquad[1]?.name || 'S. Gill';
          const openingBowlerObj =
            bowlingSquad.find((p) => p.role === 'Bowler' && p.inPlayingXI !== false) ||
            bowlingSquad[8] ||
            bowlingSquad[0];
          const nextBowler = openingBowlerObj?.name || 'M. Starc';

          const nextMatchDoc = await Match.findOneAndUpdate(
            { matchId: 'demo' },
            {
              $inc: { matchCycleId: 1 },
              $set: {
                title: `${teamAName} vs ${teamBName} — World Cup Live`,
                venue: nextOpp.venue,
                scheduleIndex: nextScheduleIndex,
                matchNumber: nextMatchNumber,
                teamA: { name: teamAName, shortName: teamAShort },
                teamB: { name: teamBName, shortName: teamBShort },
                squads: nextSquads,
                status: 'live',
                simulatorEnabled: true,
                currentInnings: 1,
                battingTeam: nextBattingTeam,
                bowlingTeam: nextBowlingTeam,
                striker: nextStriker,
                nonStriker: nextNonStriker,
                currentBowler: nextBowler,
                target: null,
                winner: null,
                firstInningsScore: { battingTeam: '', runs: 0, wickets: 0, overs: '0.0' },
                toss: {
                  winner: tossWinnerIsA ? teamAName : teamBName,
                  decision: tossDecision,
                  completed: true,
                },
                inningsStats: [],
                inningsSummaries: [],
                scoreboard: {
                  runs: 0,
                  wickets: 0,
                  legalBalls: 0,
                  overs: '0.0',
                  runRate: 0,
                },
              },
            },
            { returnDocument: 'after' }
          ).lean();

          if (process.env.NODE_ENV !== 'test' && nextMatchDoc) {
            const schedule = await getWorldCupSchedule(nextMatchDoc);
            matchHub.broadcastScheduleUpdate('demo', { schedule, match: nextMatchDoc });
          }

          console.log(
            `[Simulator:demo] Match completed; starting Match #${nextMatchNumber}: ${teamAName} vs ${teamBName}`
          );
          if (state.running) {
            const delay = Math.max(150, intervalMs - (Date.now() - tickStartedAt));
            state.timerId = setTimeout(tick, delay);
          }
          return;
        } else {
          stopSimulator(matchId);
          return;
        }
      }
    } catch (err) {
      console.error(`[Simulator:${matchId}] Error generating ball:`, err.message);
      if (err.message?.includes('already completed')) {
        stopSimulator(matchId);
        return;
      }
    }

    if (state.running) {
      const delay = Math.max(150, intervalMs - (Date.now() - tickStartedAt));
      state.timerId = setTimeout(tick, delay);
    }
  }

  // Schedule first tick
  state.timerId = setTimeout(tick, intervalMs);
  console.log(`[Simulator:${matchId}] Started (interval: ${intervalMs}ms)`);

  return state;
}

export function stopSimulator(matchId) {
  const state = activeSimulators.get(matchId);
  if (!state) return;

  state.running = false;
  if (state.timerId) {
    clearTimeout(state.timerId);
    state.timerId = null;
  }
  activeSimulators.delete(matchId);
  console.log(`[Simulator:${matchId}] Stopped`);
}

export function stopAllSimulators() {
  for (const matchId of Array.from(activeSimulators.keys())) {
    stopSimulator(matchId);
  }
}

export function isSimulatorRunning(matchId) {
  return activeSimulators.has(matchId);
}
