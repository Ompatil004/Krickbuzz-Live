import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { scoreCompletedOver } from './predictionService.js';
import { DEMO_SQUADS, getSquadForTeam } from '../simulator/squads.js';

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

    if (match.toss && match.toss.completed === false) {
      const err = new Error(`Toss must be completed before play begins for "${matchId}"`);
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
      striker: match.striker,
      currentBowler: match.currentBowler,
    });

    if (
      outcome.extraType === 'noball' &&
      outcome.wicket &&
      ['bowled', 'caught', 'lbw', 'stumped', 'hitwicket'].includes(outcome.wicketType)
    ) {
      const err = new Error(`Batter cannot be dismissed "${outcome.wicketType}" off a no-ball`);
      err.statusCode = 400;
      throw err;
    }

    let activeBowlerName = outcome.bowler || match.currentBowler || 'M. Starc';
    const existingInn = (match.inningsStats || []).find(
      (i) => i.inningsNumber === (outcome.innings ?? (match.currentInnings || 1))
    );
    const existingBowler = existingInn?.bowling?.find((b) => b.name === activeBowlerName);
    if ((existingBowler?.balls || 0) >= 24) {
      if (outcome.bowler && outcome.bowler !== match.currentBowler) {
        const err = new Error(`Bowler "${activeBowlerName}" has already bowled the maximum 4 overs`);
        err.statusCode = 400;
        throw err;
      }
      const bowlingTeamKey = match.bowlingTeam || match.teamB?.shortName || 'AUS';
      const squads =
        match.squads && Object.keys(match.squads).length >= 2 ? match.squads : DEMO_SQUADS;
      const bowlingSquad = squads[bowlingTeamKey] || getSquadForTeam(bowlingTeamKey);
      const bowlers = bowlingSquad.filter(
        (p) => (p.role === 'Bowler' || p.role === 'All-Rounder') && p.inPlayingXI !== false
      );
      const eligible = bowlers.find((p) => {
        const row = existingInn?.bowling?.find((b) => b.name === p.name);
        return (row?.balls || 0) < 24;
      });
      if (eligible) {
        activeBowlerName = eligible.name;
        match.currentBowler = eligible.name;
      } else {
        const err = new Error(`Bowler "${activeBowlerName}" has already bowled the maximum 4 overs`);
        err.statusCode = 400;
        throw err;
      }
    }

    const ball = await Ball.create({
      matchId,
      matchCycleId: match.matchCycleId || 1,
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
      batter: outcome.batter || match.striker || 'R. Sharma',
      bowler: outcome.bowler || match.currentBowler || 'M. Starc',
      commentary: null,
      commentaryStatus: 'pending',
    });

    match.scoreboard = applyBallToScoreboard(match.scoreboard, ball);

    // Update inningsStats for current innings
    const battingTeamKey = match.battingTeam || match.teamA?.shortName || 'IND';
    const bowlingTeamKey = match.bowlingTeam || match.teamB?.shortName || 'AUS';
    const squads =
      match.squads && Object.keys(match.squads).length >= 2 ? match.squads : DEMO_SQUADS;
    const battingSquad = squads[battingTeamKey] || getSquadForTeam(battingTeamKey);
    const bowlingSquad = squads[bowlingTeamKey] || getSquadForTeam(bowlingTeamKey);

    const inningsList = Array.isArray(match.inningsStats) ? [...match.inningsStats] : [];
    let currentInnStat = inningsList.find((i) => i.inningsNumber === ball.innings);
    if (!currentInnStat) {
      currentInnStat = {
        inningsNumber: ball.innings,
        battingTeam: battingTeamKey,
        bowlingTeam: bowlingTeamKey,
        batting: [],
        bowling: [],
        extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
        fallOfWickets: [],
      };
      inningsList.push(currentInnStat);
    }

    // Update batter stats
    let batterRow = currentInnStat.batting.find((b) => b.name === ball.batter);
    if (!batterRow) {
      batterRow = { name: ball.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, dismissal: 'not out' };
      currentInnStat.batting.push(batterRow);
    }
    batterRow.runs += ball.batterRuns;
    if (ball.extraType !== 'wide') batterRow.balls += 1;
    if (ball.batterRuns === 4) batterRow.fours += 1;
    if (ball.batterRuns === 6) batterRow.sixes += 1;
    if (ball.wicket) {
      batterRow.out = true;
      batterRow.dismissal =
        ball.wicketType === 'runout'
          ? 'run out'
          : `${ball.wicketType || 'out'} b ${ball.bowler}`;
      currentInnStat.fallOfWickets.push({
        wicketNumber: match.scoreboard.wickets,
        score: match.scoreboard.runs,
        overs: match.scoreboard.overs,
        batter: ball.batter,
      });
    }

    // Update extras
    if (ball.extraType === 'wide') currentInnStat.extras.wides += ball.extraRuns;
    if (ball.extraType === 'noball') currentInnStat.extras.noballs += ball.extraRuns;
    if (ball.extraType === 'bye') currentInnStat.extras.byes += ball.extraRuns;
    if (ball.extraType === 'legbye') currentInnStat.extras.legbyes += ball.extraRuns;
    currentInnStat.extras.total += ball.extraRuns;

    // Update bowler stats
    let bowlerRow = currentInnStat.bowling.find((b) => b.name === ball.bowler);
    if (!bowlerRow) {
      bowlerRow = {
        name: ball.bowler,
        balls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        currentOverRuns: 0,
      };
      currentInnStat.bowling.push(bowlerRow);
    }
    if (ball.legalDelivery) {
      bowlerRow.balls += 1;
      bowlerRow.overs = calculateOvers(bowlerRow.balls);
    }
    if (ball.extraType !== 'bye' && ball.extraType !== 'legbye') {
      bowlerRow.runs += ball.totalRuns;
      bowlerRow.currentOverRuns = (bowlerRow.currentOverRuns || 0) + ball.totalRuns;
    }
    if (ball.wicket && ball.wicketType !== 'runout') {
      bowlerRow.wickets += 1;
    }
    if (ball.legalDelivery && ball.ballInOver === 6) {
      if ((bowlerRow.currentOverRuns || 0) === 0) {
        bowlerRow.maidens += 1;
      }
      bowlerRow.currentOverRuns = 0;
    }

    match.inningsStats = inningsList;
    match.markModified('inningsStats');

    // Rotate strike & update striker/nonStriker/currentBowler
    if (ball.wicket && match.scoreboard.wickets < 10) {
      const nextIdx = Math.min(battingSquad.length - 1, match.scoreboard.wickets + 1);
      match.striker = battingSquad[nextIdx]?.name || match.striker;
    } else if (ball.batterRuns % 2 === 1) {
      const temp = match.striker;
      match.striker = match.nonStriker;
      match.nonStriker = temp;
    }
    if (ball.legalDelivery && ball.ballInOver === 6) {
      const temp = match.striker;
      match.striker = match.nonStriker;
      match.nonStriker = temp;
      const bowlers = bowlingSquad.filter(
        (p) => (p.role === 'Bowler' || p.role === 'All-Rounder') && p.inPlayingXI !== false
      );
      const underLimit = bowlers.filter((p) => {
        const row = currentInnStat.bowling.find((b) => b.name === p.name);
        return (row?.balls || 0) < 24;
      });
      const eligibleBowlers = underLimit.filter((p) => p.name !== match.currentBowler);
      const pool = eligibleBowlers.length > 0 ? eligibleBowlers : underLimit;
      if (pool.length > 0) {
        match.currentBowler = pool[(over + 1) % pool.length].name;
      }
    }

    const inningsEnded =
      match.scoreboard.wickets >= 10 || match.scoreboard.legalBalls >= maxBalls;
    const targetReached =
      match.currentInnings === 2 &&
      match.target !== null &&
      match.scoreboard.runs >= match.target;

    let endedInningsNumber = null;

    if (match.currentInnings === 1 && inningsEnded) {
      endedInningsNumber = 1;
      const prevBatting = match.battingTeam || match.teamA.shortName;
      const prevBowling = match.bowlingTeam || match.teamB.shortName;
      match.firstInningsScore = {
        battingTeam: prevBatting,
        runs: match.scoreboard.runs,
        wickets: match.scoreboard.wickets,
        overs: match.scoreboard.overs,
      };
      match.target = match.scoreboard.runs + 1;
      match.currentInnings = 2;
      match.battingTeam = prevBowling;
      match.bowlingTeam = prevBatting;
      const nextBatSquad = squads[match.battingTeam] || getSquadForTeam(match.battingTeam);
      const nextBowlSquad = squads[match.bowlingTeam] || getSquadForTeam(match.bowlingTeam);
      match.striker = nextBatSquad[0].name;
      match.nonStriker = nextBatSquad[1].name;
      const nextBowlers = nextBowlSquad.filter(
        (p) => p.role === 'Bowler' || p.role === 'All-Rounder'
      );
      match.currentBowler = (nextBowlers[0] || nextBowlSquad[9]).name;
      match.scoreboard = {
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
      };
      console.log(
        `[Scoring] Match "${matchId}" Innings 1 complete. Target for ${match.battingTeam}: ${match.target}`
      );
    } else if (match.currentInnings === 2 && (targetReached || inningsEnded)) {
      endedInningsNumber = 2;
      if (targetReached) {
        const wRem = 10 - match.scoreboard.wickets;
        match.winner = `${match.battingTeam} won by ${wRem} wicket${wRem === 1 ? '' : 's'}`;
      } else if (match.target !== null && match.scoreboard.runs === match.target - 1) {
        match.winner = 'Match Tied';
      } else if (match.target !== null) {
        const rRem = match.target - 1 - match.scoreboard.runs;
        match.winner = `${match.bowlingTeam} won by ${rRem} run${rRem === 1 ? '' : 's'}`;
      }
      match.status = 'completed';
      match.simulatorEnabled = false;
      console.log(
        `[Scoring] Match "${matchId}" completed (${match.scoreboard.runs}/${match.scoreboard.wickets} in ${match.scoreboard.overs} ov). ${match.winner || ''}`
      );
    }

    match.lastSeq = ball.seq;
    await match.save();

    const cycleId = ball.matchCycleId || match.matchCycleId || 1;

    // When the first delivery of a new over (over > 0) is persisted, score the previous over
    if (ball.over > 0 && ball.ballInOver === 1) {
      try {
        await scoreCompletedOver(matchId, ball.innings, ball.over - 1, cycleId);
      } catch (err) {
        console.error(
          `[Scoring] Failed to score over ${ball.over - 1} for match "${matchId}":`,
          err.message
        );
      }
    }

    // Score the final over immediately when an innings or match completes
    if (endedInningsNumber !== null) {
      try {
        await scoreCompletedOver(matchId, ball.innings, ball.over, cycleId);
      } catch (err) {
        console.error(
          `[Scoring] Failed to score final over ${ball.over} for match "${matchId}":`,
          err.message
        );
      }
    }

    return { ball, match, endedInningsNumber };
  });
}
