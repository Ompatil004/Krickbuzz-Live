import Match from '../models/Match.js';
import { DEMO_SQUADS } from '../simulator/squads.js';

/**
 * Ensures the default "demo" match exists on startup without overwriting
 * existing match data or resetting scores/sequences.
 */
export async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: 'demo' });
  if (existing) {
    if (existing.status === 'completed' || (existing.scoreboard?.wickets || 0) >= 10) {
      if ((existing.currentInnings || 1) === 1) {
        existing.firstInningsScore = {
          runs: existing.scoreboard?.runs || 0,
          wickets: existing.scoreboard?.wickets || 0,
          overs: existing.scoreboard?.overs || '0.0',
        };
        existing.target = (existing.scoreboard?.runs || 0) + 1;
        existing.currentInnings = 2;
        existing.battingTeam = existing.teamB?.shortName || 'AUS';
        existing.bowlingTeam = existing.teamA?.shortName || 'IND';
        existing.winner = null;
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
        console.log(
          `[MatchInit] Transitioned legacy demo Innings 1 -> Innings 2 (Target: ${existing.target})`
        );
        return existing;
      }

      existing.status = 'live';
      existing.simulatorEnabled = true;
      existing.currentInnings = 1;
      existing.battingTeam = existing.teamA?.shortName || 'IND';
      existing.bowlingTeam = existing.teamB?.shortName || 'AUS';
      existing.target = null;
      existing.winner = null;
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
    matchCycleId: 1,
    striker: DEMO_SQUADS.IND[0].name,
    nonStriker: DEMO_SQUADS.IND[1].name,
    currentBowler: DEMO_SQUADS.AUS[8].name,
    squads: DEMO_SQUADS,
  });

  console.log('[MatchInit] Created demo match (IND vs AUS)');
  return demoMatch;
}
