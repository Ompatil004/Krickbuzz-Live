import Match from '../models/Match.js';
import { DEMO_SQUADS } from '../simulator/squads.js';

/**
 * Ensures the default "demo" match exists on startup without overwriting
 * existing match data or resetting scores/sequences.
 */
export async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: 'demo' });
  if (existing) {
    let needsSave = false;
    if (
      !existing.toss?.completed ||
      (existing.currentInnings === 1 &&
        existing.battingTeam === 'IND' &&
        existing.toss?.winner === 'Australia' &&
        existing.toss?.decision === 'bat')
    ) {
      existing.toss = {
        winner: existing.teamA?.name || 'India',
        decision: 'bat',
        completed: true,
      };
      needsSave = true;
    }

    if (
      !existing.squads?.IND?.length ||
      existing.squads.IND.length < 15 ||
      !existing.squads?.AUS?.length ||
      existing.squads.AUS.length < 15 ||
      !existing.squads.IND[0]?.id
    ) {
      existing.squads = DEMO_SQUADS;
      needsSave = true;
    }

    // Detect legacy contaminated inningsStats (e.g. >2 not-out batters or wrong-team batter)
    const activeInnStat = (existing.inningsStats || []).find(
      (i) => i.inningsNumber === (existing.currentInnings || 1)
    );
    const notOutCount = activeInnStat
      ? (activeInnStat.batting || []).filter((b) => !b.out).length
      : 0;
    const validTeamNames = new Set(
      (DEMO_SQUADS[existing.battingTeam || 'IND'] || []).map((p) => p.name)
    );
    const hasWrongTeamBatter = activeInnStat
      ? (activeInnStat.batting || []).some((b) => !validTeamNames.has(b.name))
      : false;

    if (notOutCount > 2 || hasWrongTeamBatter) {
      existing.status = 'live';
      existing.simulatorEnabled = true;
      existing.currentInnings = 1;
      existing.battingTeam = existing.teamA?.shortName || 'IND';
      existing.bowlingTeam = existing.teamB?.shortName || 'AUS';
      existing.striker = DEMO_SQUADS.IND[0].name;
      existing.nonStriker = DEMO_SQUADS.IND[1].name;
      existing.currentBowler = DEMO_SQUADS.AUS[8].name;
      existing.target = null;
      existing.winner = null;
      existing.inningsStats = [];
      existing.inningsSummaries = [];
      existing.matchCycleId = (existing.matchCycleId || 1) + 1;
      existing.scoreboard = {
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
      };
      await existing.save();
      console.log('[MatchInit] Reset contaminated legacy demo match to clean T20 cycle');
      return existing;
    }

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
        existing.striker = DEMO_SQUADS.AUS[0].name;
        existing.nonStriker = DEMO_SQUADS.AUS[1].name;
        existing.currentBowler = DEMO_SQUADS.IND[9].name; // J. Bumrah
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
      existing.striker = DEMO_SQUADS.IND[0].name;
      existing.nonStriker = DEMO_SQUADS.IND[1].name;
      existing.currentBowler = DEMO_SQUADS.AUS[8].name; // M. Starc
      existing.target = null;
      existing.winner = null;
      existing.inningsStats = [];
      existing.inningsSummaries = [];
      existing.matchCycleId = (existing.matchCycleId || 1) + 1;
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

    if (needsSave) {
      await existing.save();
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
    toss: {
      winner: 'India',
      decision: 'bat',
      completed: true,
    },
    striker: DEMO_SQUADS.IND[0].name,
    nonStriker: DEMO_SQUADS.IND[1].name,
    currentBowler: DEMO_SQUADS.AUS[8].name,
    squads: DEMO_SQUADS,
  });

  console.log('[MatchInit] Created demo match (IND vs AUS)');
  return demoMatch;
}
