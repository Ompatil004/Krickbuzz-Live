import { persistAndScoreBall } from '../services/scoringService.js';
import { generateBallOutcome } from './ballGenerator.js';
import { generateCommentaryForBall } from '../ai/commentaryService.js';

const DEFAULT_INTERVAL_MS = 2500;
const activeSimulators = new Map();

/**
 * Generates, persists, scores, and optionally broadcasts one simulated delivery.
 */
export async function simulateSingleBall(matchId, onBallGenerated) {
  const { ball, match } = await persistAndScoreBall(matchId, ({ over }) =>
    generateBallOutcome({ over })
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
export function startSimulator(
  matchId,
  { intervalMs = DEFAULT_INTERVAL_MS, onBallGenerated } = {}
) {
  if (activeSimulators.has(matchId)) {
    return activeSimulators.get(matchId);
  }

  const state = {
    running: true,
    timerId: null,
  };

  activeSimulators.set(matchId, state);

  async function tick() {
    if (!state.running) return;

    try {
      await simulateSingleBall(matchId, onBallGenerated);
    } catch (err) {
      console.error(`[Simulator:${matchId}] Error generating ball:`, err.message);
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
