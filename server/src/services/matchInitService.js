import Match from '../models/Match.js';
import MatchHistory from '../models/MatchHistory.js';
import {
  DEMO_SQUADS,
  WC_OPPONENTS,
  getMatchSquads,
  getOpponentByIndex,
  getSquadForTeam,
} from '../simulator/squads.js';

export function computePlayerOfTheMatch(match) {
  if (!match || !Array.isArray(match.inningsStats)) return null;
  const teamAShort = (match.teamA?.shortName || 'IND').toUpperCase();
  const teamAName = (match.teamA?.name || 'India').toLowerCase();
  const teamBShort = (match.teamB?.shortName || 'AUS').toUpperCase();
  const teamBName = (match.teamB?.name || 'Australia').toLowerCase();
  const wLower = (match.winner || '').toLowerCase();

  let winningShort = null;
  if (wLower.includes(teamBShort.toLowerCase()) || wLower.includes(teamBName)) {
    winningShort = teamBShort;
  } else if (wLower.includes(teamAShort.toLowerCase()) || wLower.includes(teamAName)) {
    winningShort = teamAShort;
  }

  const impactMap = new Map();
  for (const inn of match.inningsStats) {
    const innBatTeam = (inn.battingTeam || '').toUpperCase();
    const innBowlTeam = (inn.bowlingTeam || '').toUpperCase();
    if (!winningShort || innBatTeam === winningShort) {
      for (const b of inn.batting || []) {
        const cur = impactMap.get(b.name) || { name: b.name, runs: 0, wickets: 0, score: 0 };
        cur.runs += b.runs || 0;
        cur.score += b.runs || 0;
        impactMap.set(b.name, cur);
      }
    }
    if (!winningShort || innBowlTeam === winningShort) {
      for (const bw of inn.bowling || []) {
        const cur = impactMap.get(bw.name) || { name: bw.name, runs: 0, wickets: 0, score: 0 };
        cur.wickets += bw.wickets || 0;
        cur.score += (bw.wickets || 0) * 25;
        impactMap.set(bw.name, cur);
      }
    }
  }

  let best = null;
  for (const entry of impactMap.values()) {
    if (!best || entry.score > best.score) best = entry;
  }
  if (!best) return null;

  const statsParts = [];
  if (best.runs > 0) statsParts.push(`${best.runs} runs`);
  if (best.wickets > 0) statsParts.push(`${best.wickets} wkts`);
  return {
    name: best.name,
    summary: statsParts.join(', '),
  };
}

export async function recordCompletedMatchHistory(matchSnapshot) {
  if (!matchSnapshot || !matchSnapshot.winner) return null;
  const inn1Stat = (matchSnapshot.inningsStats || []).find((i) => i.inningsNumber === 1);
  const inn2Stat = (matchSnapshot.inningsStats || []).find((i) => i.inningsNumber === 2);

  const firstInningsScore = {
    battingTeam:
      matchSnapshot.firstInningsScore?.battingTeam ||
      inn1Stat?.battingTeam ||
      matchSnapshot.teamA?.shortName ||
      'IND',
    runs: matchSnapshot.firstInningsScore?.runs ?? 0,
    wickets: matchSnapshot.firstInningsScore?.wickets ?? 0,
    overs: matchSnapshot.firstInningsScore?.overs || '20.0',
  };

  const secondInningsScore = {
    battingTeam:
      inn2Stat?.battingTeam ||
      matchSnapshot.battingTeam ||
      matchSnapshot.teamB?.shortName ||
      'AUS',
    runs: matchSnapshot.scoreboard?.runs ?? 0,
    wickets: matchSnapshot.scoreboard?.wickets ?? 0,
    overs: matchSnapshot.scoreboard?.overs || '20.0',
  };

  const potm = computePlayerOfTheMatch(matchSnapshot) || { name: '', summary: '' };

  await MatchHistory.updateOne(
    { matchId: matchSnapshot.matchId || 'demo', matchCycleId: matchSnapshot.matchCycleId || 1 },
    {
      $setOnInsert: {
        matchId: matchSnapshot.matchId || 'demo',
        matchCycleId: matchSnapshot.matchCycleId || 1,
        matchNumber: matchSnapshot.matchNumber || 1,
        title: matchSnapshot.title || 'India T20 Match',
        venue: matchSnapshot.venue || 'Narendra Modi Stadium, Ahmedabad',
        teamA: matchSnapshot.teamA || { name: 'India', shortName: 'IND' },
        teamB: matchSnapshot.teamB || { name: 'Australia', shortName: 'AUS' },
        toss: matchSnapshot.toss
          ? { winner: matchSnapshot.toss.winner, decision: matchSnapshot.toss.decision }
          : { winner: 'India', decision: 'bat' },
        firstInningsScore,
        secondInningsScore,
        winner: matchSnapshot.winner,
        playerOfTheMatch: potm,
        inningsSummaries: matchSnapshot.inningsSummaries || [],
        completedAt: new Date(),
      },
    },
    { upsert: true }
  ).catch(() => {});

  return potm;
}

export async function ensureInitialWorldCupHistory() {
  const count = await MatchHistory.countDocuments({ matchId: 'demo' });
  if (count > 0) return;

  const now = Date.now();
  await MatchHistory.insertMany([
    {
      matchId: 'demo',
      matchCycleId: -2,
      matchNumber: 1,
      title: 'India vs West Indies — International T20',
      venue: 'Rajiv Gandhi Intl Stadium, Hyderabad',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'West Indies', shortName: 'WI' },
      toss: { winner: 'India', decision: 'bat' },
      firstInningsScore: { battingTeam: 'IND', runs: 192, wickets: 4, overs: '20.0' },
      secondInningsScore: { battingTeam: 'WI', runs: 174, wickets: 8, overs: '20.0' },
      winner: 'IND won by 18 runs',
      playerOfTheMatch: { name: 'V. Kohli', summary: '74 runs' },
      completedAt: new Date(now - 2 * 3600_000),
    },
    {
      matchId: 'demo',
      matchCycleId: -1,
      matchNumber: 2,
      title: 'India vs Afghanistan — International T20',
      venue: 'Arun Jaitley Stadium, Delhi',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Afghanistan', shortName: 'AFG' },
      toss: { winner: 'Afghanistan', decision: 'bat' },
      firstInningsScore: { battingTeam: 'AFG', runs: 158, wickets: 7, overs: '20.0' },
      secondInningsScore: { battingTeam: 'IND', runs: 162, wickets: 3, overs: '17.4' },
      winner: 'IND won by 7 wickets',
      playerOfTheMatch: { name: 'J. Bumrah', summary: '3 wkts' },
      completedAt: new Date(now - 3600_000),
    },
  ]).catch(() => {});
}

export async function getWorldCupSchedule(activeMatch) {
  const past = await MatchHistory.find({ matchId: 'demo' })
    .sort({ completedAt: -1 })
    .limit(8)
    .lean();

  const currentIdx = activeMatch?.scheduleIndex ?? 0;
  const currentMatchNum = activeMatch?.matchNumber || 1;
  const upcoming = [];

  for (let offset = 1; offset < WC_OPPONENTS.length; offset += 1) {
    const opp = getOpponentByIndex(currentIdx + offset);
    upcoming.push({
      matchNumber: currentMatchNum + offset,
      title: `India vs ${opp.name} — T20 Match`,
      venue: opp.venue,
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: opp.name, shortName: opp.shortName },
      status: 'upcoming',
    });
  }

  return {
    live: activeMatch
      ? {
          matchNumber: currentMatchNum,
          title: activeMatch.title,
          venue: activeMatch.venue || getOpponentByIndex(currentIdx).venue,
          teamA: activeMatch.teamA,
          teamB: activeMatch.teamB,
          status: activeMatch.status,
          currentInnings: activeMatch.currentInnings,
          battingTeam: activeMatch.battingTeam,
          scoreboard: activeMatch.scoreboard,
        }
      : null,
    upcoming,
    past,
  };
}

function getDefaultOpeningBowler(squad) {
  const bowler = squad.find((p) => p.role === 'Bowler' && p.inPlayingXI !== false);
  return (bowler || squad[8] || squad[0]).name;
}

/**
 * Ensures the default "demo" match exists on startup without overwriting
 * existing match data or resetting scores/sequences.
 */
export async function ensureDemoMatch() {
  const existing = await Match.findOne({ matchId: 'demo' });
  if (existing) {
    let needsSave = false;
    const teamAShort = existing.teamA?.shortName || 'IND';
    const teamBShort = existing.teamB?.shortName || 'AUS';
    const teamAName = existing.teamA?.name || 'India';
    const teamBName = existing.teamB?.name || 'Australia';

    if (
      !existing.toss?.completed ||
      (existing.currentInnings === 1 &&
        existing.battingTeam === teamAShort &&
        existing.toss?.winner === teamBName &&
        existing.toss?.decision === 'bat')
    ) {
      existing.toss = {
        winner: teamAName,
        decision: 'bat',
        completed: true,
      };
      needsSave = true;
    }

    if (
      !existing.squads?.[teamAShort]?.length ||
      existing.squads[teamAShort].length < 15 ||
      !existing.squads?.[teamBShort]?.length ||
      existing.squads[teamBShort].length < 15 ||
      !existing.squads[teamAShort][0]?.id
    ) {
      existing.squads = getMatchSquads(teamAShort, teamBShort);
      needsSave = true;
    }

    if (typeof existing.title === 'string' && /world cup/i.test(existing.title)) {
      existing.title = `${teamAName} vs ${teamBName} — Live Match`;
      needsSave = true;
    }

    // Detect legacy contaminated inningsStats (e.g. >2 not-out batters or wrong-team batter)
    const activeInnStat = (existing.inningsStats || []).find(
      (i) => i.inningsNumber === (existing.currentInnings || 1)
    );
    const notOutCount = activeInnStat
      ? (activeInnStat.batting || []).filter((b) => !b.out).length
      : 0;
    const activeBatSquad = getSquadForTeam(existing.battingTeam || teamAShort);
    const validTeamNames = new Set(activeBatSquad.map((p) => p.name));
    const hasWrongTeamBatter = activeInnStat
      ? (activeInnStat.batting || []).some((b) => !validTeamNames.has(b.name))
      : false;

    if (notOutCount > 2 || hasWrongTeamBatter) {
      const batSquad = getSquadForTeam(teamAShort);
      const bowlSquad = getSquadForTeam(teamBShort);
      existing.status = 'live';
      existing.simulatorEnabled = true;
      existing.currentInnings = 1;
      existing.battingTeam = teamAShort;
      existing.bowlingTeam = teamBShort;
      existing.striker = batSquad[0].name;
      existing.nonStriker = batSquad[1].name;
      existing.currentBowler = getDefaultOpeningBowler(bowlSquad);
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
        const nextBatSquad = getSquadForTeam(teamBShort);
        const nextBowlSquad = getSquadForTeam(teamAShort);
        existing.firstInningsScore = {
          battingTeam: teamAShort,
          runs: existing.scoreboard?.runs || 0,
          wickets: existing.scoreboard?.wickets || 0,
          overs: existing.scoreboard?.overs || '0.0',
        };
        existing.target = (existing.scoreboard?.runs || 0) + 1;
        existing.currentInnings = 2;
        existing.battingTeam = teamBShort;
        existing.bowlingTeam = teamAShort;
        existing.striker = nextBatSquad[0].name;
        existing.nonStriker = nextBatSquad[1].name;
        existing.currentBowler = getDefaultOpeningBowler(nextBowlSquad);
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

      const batSquad = getSquadForTeam(teamAShort);
      const bowlSquad = getSquadForTeam(teamBShort);
      existing.status = 'live';
      existing.simulatorEnabled = true;
      existing.currentInnings = 1;
      existing.battingTeam = teamAShort;
      existing.bowlingTeam = teamBShort;
      existing.striker = batSquad[0].name;
      existing.nonStriker = batSquad[1].name;
      existing.currentBowler = getDefaultOpeningBowler(bowlSquad);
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
    title: 'India vs Australia — Live Match',
    venue: WC_OPPONENTS[0].venue,
    scheduleIndex: 0,
    matchNumber: 1,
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
    squads: getMatchSquads('IND', 'AUS'),
  });

  console.log('[MatchInit] Created demo match (IND vs AUS)');
  return demoMatch;
}
