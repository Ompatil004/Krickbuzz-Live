import Match from '../models/Match.js';

/**
 * Ensures the default "demo" match exists on startup without overwriting
 * existing match data or resetting scores/sequences.
 */
export async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: 'demo' });
  if (existing) {
    if (existing.status === 'completed' || (existing.scoreboard?.wickets || 0) >= 10) {
      existing.status = 'live';
      existing.simulatorEnabled = true;
      existing.scoreboard = {
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
      };
      await existing.save();
      console.log('[MatchInit] Demo match was completed; reset scoreboard for live demo');
      return existing;
    }
    console.log(
      `[MatchInit] Demo match found (${existing.scoreboard.runs}/${existing.scoreboard.wickets} in ${existing.scoreboard.overs} ov)`
    );
    return existing;
  }

  const demoMatch = await Match.create({
    matchId: 'demo',
    title: 'India vs Australia — Live Demo Match',
    status: 'live',
    teamA: { name: 'India', shortName: 'IND' },
    teamB: { name: 'Australia', shortName: 'AUS' },
    currentInnings: 1,
    battingTeam: 'IND',
    bowlingTeam: 'AUS',
    scoreboard: {
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      overs: '0.0',
      runRate: 0,
    },
    simulatorEnabled: true,
  });

  console.log('[MatchInit] Created demo match (IND vs AUS)');
  return demoMatch;
}
