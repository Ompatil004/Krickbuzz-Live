import Match from '../models/Match.js';
import { persistAndScoreBall } from '../services/scoringService.js';
import { generateBallOutcome } from './ballGenerator.js';
import { generateCommentaryForBall } from '../ai/commentaryService.js';

const DEFAULT_INTERVAL_MS = 3000;
const activeSimulators = new Map();

/**
 * Generates, persists, scores, and optionally broadcasts one simulated delivery.
 */
export async function simulateSingleBall(matchId, onBallGenerated) {
  const { ball, match } = await persistAndScoreBall(
    matchId,
    ({ over, striker, currentBowler }) =>
      generateBallOutcome({ over, batter: striker, bowler: currentBowler })
  );

  if (onBallGenerated) {
    onBallGenerated(ball, match);
  }

  // Trigger AI commentary asynchronously; never block ball delivery
  generateCommentaryForBall(ball);

  return { ball, match };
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
  };

  activeSimulators.set(matchId, state);

  async function tick() {
    if (!state.running) return;

    try {
      const { match: updatedMatch } = await simulateSingleBall(matchId, onBallGenerated);
      if (updatedMatch.status === 'completed') {
        if (matchId === 'demo') {
          // Automatically start a new T20 match cycle with a random toss while preserving previous deliveries
          const teamAShort = updatedMatch.teamA?.shortName || 'IND';
          const teamBShort = updatedMatch.teamB?.shortName || 'AUS';
          const teamAName = updatedMatch.teamA?.name || 'India';
          const teamBName = updatedMatch.teamB?.name || 'Australia';
          const tossWinnerIsA = Math.random() < 0.5;
          const tossDecision = Math.random() < 0.5 ? 'bat' : 'bowl';
          const teamABatsFirst =
            (tossWinnerIsA && tossDecision === 'bat') ||
            (!tossWinnerIsA && tossDecision === 'bowl');
          const nextBattingTeam = teamABatsFirst ? teamAShort : teamBShort;
          const nextBowlingTeam = teamABatsFirst ? teamBShort : teamAShort;
          const battingSquad = updatedMatch.squads?.[nextBattingTeam] || [];
          const bowlingSquad = updatedMatch.squads?.[nextBowlingTeam] || [];
          const nextStriker =
            battingSquad[0]?.name || (nextBattingTeam === 'IND' ? 'R. Sharma' : 'T. Head');
          const nextNonStriker =
            battingSquad[1]?.name || (nextBattingTeam === 'IND' ? 'S. Gill' : 'M. Marsh');
          const nextBowler =
            bowlingSquad[8]?.name || (nextBowlingTeam === 'AUS' ? 'M. Starc' : 'J. Bumrah');

          await Match.updateOne(
            { matchId: 'demo' },
            {
              $inc: { matchCycleId: 1 },
              $set: {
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
                toss: {
                  winner: tossWinnerIsA ? teamAName : teamBName,
                  decision: tossDecision,
                  completed: true,
                },
                inningsStats: [],
                scoreboard: {
                  runs: 0,
                  wickets: 0,
                  legalBalls: 0,
                  overs: '0.0',
                  runRate: 0,
                },
              },
            }
          );
          console.log('[Simulator:demo] Match completed; pausing 60s before next T20 match cycle');
          if (state.running) {
            state.timerId = setTimeout(tick, 60000);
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
      state.timerId = setTimeout(tick, intervalMs);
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
