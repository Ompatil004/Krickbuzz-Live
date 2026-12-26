import Match from '../models/Match.js';
import Ball from '../models/Ball.js';
import { geminiService } from './geminiService.js';

const INSUFFICIENT_DATA = "I don't have enough match data to answer that yet.";
const UNRELATED_QUESTION = 'I can only answer questions about the current match.';

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses a natural-language question into a deterministic match query intent.
 */
export function parseMatchIntent(question) {
  const q = question.trim().toLowerCase();

  if (/top\s+scorer|highest\s+scorer|most\s+runs/.test(q)) {
    return { intent: 'top_scorer' };
  }

  const playerRunsMatch = q.match(
    /how\s+many\s+runs\s+(?:has|did)\s+([a-z.\s]+?)\s+(?:scored|score|made)/i
  );
  if (playerRunsMatch) {
    return { intent: 'player_runs', player: playerRunsMatch[1].trim() };
  }

  const bowlerWicketsMatch = q.match(
    /how\s+many\s+wickets\s+(?:has|did)\s+([a-z.\s]+?)\s+(?:taken|take|got)/i
  );
  if (bowlerWicketsMatch) {
    return { intent: 'bowler_wickets', player: bowlerWicketsMatch[1].trim() };
  }

  if (/how\s+many\s+fours|total\s+fours|fours\s+scored/.test(q)) {
    return { intent: 'fours' };
  }

  if (/how\s+many\s+sixes|total\s+sixes|sixes\s+scored/.test(q)) {
    return { intent: 'sixes' };
  }

  const overMatch = q.match(/(?:in|during)\s+over\s+(\d+)/i);
  if (overMatch) {
    return { intent: 'over_runs', over: Number(overMatch[1]) };
  }

  if (/last\s+over|previous\s+over/.test(q)) {
    return { intent: 'last_over' };
  }

  if (/run\s*rate/.test(q)) {
    return { intent: 'run_rate' };
  }

  if (/how\s+many\s+overs|overs\s+completed|current\s+over/.test(q)) {
    return { intent: 'overs' };
  }

  const playerWicketsMatch = q.match(
    /^([a-z.\s]+?)\s+(?:total\s+)?wickets?$/i
  );
  if (playerWicketsMatch) {
    return { intent: 'bowler_wickets', player: playerWicketsMatch[1].trim() };
  }

  if (/how\s+many\s+wickets|wickets\s+(?:have\s+)?fallen/.test(q)) {
    return { intent: 'wickets' };
  }

  const mentionsKnownPlayer = /\b(rohit|sharma|virat|kohli|shubman|gill|surya|suryakumar|yadav|rahul|hardik|pandya|jadeja|ravindra|bumrah|jasprit|siraj|kuldeep|axar|patel|arshdeep|head|travis|marsh|smith|steve|maxwell|glenn|inglis|stoinis|marcus|david|cummins|pat|starc|zampa|adam|hazlewood|josh|carey|green|ellis|abbott)\b/.test(
    q
  );

  if (!mentionsKnownPlayer && /current\s+score|what\s+is\s+the\s+score|\bscore\b/.test(q)) {
    return { intent: 'score' };
  }

  if (/who\s+is\s+batting|current\s+batter|batsman/.test(q)) {
    return { intent: 'who_batting' };
  }

  if (/who\s+is\s+bowling|current\s+bowler/.test(q)) {
    return { intent: 'who_bowling' };
  }

  return { intent: 'unrelated' };
}

/**
 * Executes a deterministic MongoDB query for the parsed intent.
 */
export async function executeMatchQuery(matchId, question) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    const err = new Error(`Match "${matchId}" not found`);
    err.statusCode = 404;
    throw err;
  }

  const parsed = parseMatchIntent(question);

  const sb = match.scoreboard || { runs: 0, wickets: 0, legalBalls: 0, overs: '0.0', runRate: 0 };
  const currentInnings = match.currentInnings || 1;
  const cycleId = match.matchCycleId || 1;
  const cycleFilter = { matchId, matchCycleId: cycleId, innings: currentInnings };
  const currentInnStat = (match.inningsStats || []).find(
    (i) => i.inningsNumber === currentInnings
  );

  switch (parsed.intent) {
    case 'score':
      return {
        answer: `${match.battingTeam || match.teamA.shortName} are ${sb.runs}/${sb.wickets} in ${sb.overs} overs.`,
        grounded: true,
      };

    case 'wickets':
      return {
        answer: `${sb.wickets} wicket${sb.wickets === 1 ? '' : 's'} ${sb.wickets === 1 ? 'has' : 'have'} fallen so far.`,
        grounded: true,
      };

    case 'run_rate':
      return {
        answer: `The current run rate is ${sb.runRate} runs per over.`,
        grounded: true,
      };

    case 'overs':
      return {
        answer: `${sb.overs} overs have been completed (${sb.legalBalls} legal balls).`,
        grounded: true,
      };

    case 'top_scorer': {
      const batting = currentInnStat?.batting || [];
      if (batting.length > 0) {
        const sorted = [...batting].sort((a, b) => b.runs - a.runs);
        const top = sorted[0];
        return {
          answer: `${top.name} is the top scorer with ${top.runs} runs (Innings ${currentInnings}).`,
          grounded: true,
        };
      }
      const [top] = await Ball.aggregate([
        { $match: cycleFilter },
        { $group: { _id: '$batter', runs: { $sum: '$batterRuns' } } },
        { $sort: { runs: -1, _id: 1 } },
        { $limit: 1 },
      ]);
      if (!top) return { answer: INSUFFICIENT_DATA, grounded: true };
      return {
        answer: `${top._id} is the top scorer with ${top.runs} runs (Innings ${currentInnings}).`,
        grounded: true,
      };
    }

    case 'player_runs': {
      const regex = new RegExp(escapeRegex(parsed.player), 'i');
      for (const inn of match.inningsStats || []) {
        const found = (inn.batting || []).find((b) => regex.test(b.name));
        if (found) {
          return {
            answer: `${found.name} has scored ${found.runs} runs (${found.balls} balls).`,
            grounded: true,
          };
        }
      }
      const [agg] = await Ball.aggregate([
        { $match: { matchId, matchCycleId: cycleId, batter: regex } },
        { $group: { _id: '$batter', runs: { $sum: '$batterRuns' } } },
      ]);
      if (agg) {
        return {
          answer: `${agg._id} has scored ${agg.runs} runs.`,
          grounded: true,
        };
      }
      const allSquad = Object.entries(match.squads || {}).flatMap(([teamName, list]) =>
        (list || []).map((p) => ({ ...p, teamName }))
      );
      const squadPlayer = allSquad.find((p) => regex.test(p.name));
      if (squadPlayer) {
        return {
          answer: `${squadPlayer.name} (${squadPlayer.teamName}) has not batted yet in this match.`,
          grounded: true,
        };
      }
      return { answer: INSUFFICIENT_DATA, grounded: true };
    }

    case 'bowler_wickets': {
      const regex = new RegExp(escapeRegex(parsed.player), 'i');
      for (const inn of match.inningsStats || []) {
        const bw = (inn.bowling || []).find((b) => regex.test(b.name));
        if (bw) {
          return {
            answer: `${bw.name} has taken ${bw.wickets} wicket${bw.wickets === 1 ? '' : 's'} (${bw.overs} ov, ${bw.runs} runs).`,
            grounded: true,
          };
        }
      }
      const balls = await Ball.find({
        matchId,
        matchCycleId: cycleId,
        bowler: regex,
      })
        .select('bowler wicket wicketType')
        .lean();
      if (balls.length > 0) {
        const wickets = balls.filter((b) => b.wicket && b.wicketType !== 'runout').length;
        return {
          answer: `${balls[0].bowler} has taken ${wickets} wicket${wickets === 1 ? '' : 's'}.`,
          grounded: true,
        };
      }
      const allSquad = Object.entries(match.squads || {}).flatMap(([teamName, list]) =>
        (list || []).map((p) => ({ ...p, teamName }))
      );
      const squadPlayer = allSquad.find((p) => regex.test(p.name));
      if (squadPlayer) {
        return {
          answer: `${squadPlayer.name} (${squadPlayer.teamName}) has not bowled yet in this match (0 wickets).`,
          grounded: true,
        };
      }
      return { answer: INSUFFICIENT_DATA, grounded: true };
    }

    case 'fours': {
      const count = await Ball.countDocuments({ ...cycleFilter, batterRuns: 4 });
      return {
        answer: `${count} four${count === 1 ? '' : 's'} ${count === 1 ? 'has' : 'have'} been scored.`,
        grounded: true,
      };
    }

    case 'sixes': {
      const count = await Ball.countDocuments({ ...cycleFilter, batterRuns: 6 });
      return {
        answer: `${count} six${count === 1 ? '' : 'es'} ${count === 1 ? 'has' : 'have'} been scored.`,
        grounded: true,
      };
    }

    case 'who_batting': {
      const lastBall = await Ball.findOne(cycleFilter).sort({ seq: -1 }).select('batter').lean();
      if (!lastBall) return { answer: INSUFFICIENT_DATA, grounded: true };
      return {
        answer: `${lastBall.batter} was the most recent batter on strike.`,
        grounded: true,
      };
    }

    case 'who_bowling': {
      const lastBall = await Ball.findOne(cycleFilter).sort({ seq: -1 }).select('bowler').lean();
      if (!lastBall) return { answer: INSUFFICIENT_DATA, grounded: true };
      return {
        answer: `${lastBall.bowler} is currently bowling.`,
        grounded: true,
      };
    }

    case 'over_runs': {
      const balls = await Ball.find({ ...cycleFilter, over: parsed.over }).select('totalRuns').lean();
      if (balls.length === 0) return { answer: INSUFFICIENT_DATA, grounded: true };
      const runs = balls.reduce((sum, b) => sum + b.totalRuns, 0);
      return {
        answer: `${runs} run${runs === 1 ? '' : 's'} were scored in over ${parsed.over}.`,
        grounded: true,
      };
    }

    case 'last_over': {
      const lastBall = await Ball.findOne(cycleFilter).sort({ seq: -1 }).select('over').lean();
      if (!lastBall) return { answer: INSUFFICIENT_DATA, grounded: true };
      const targetOver = lastBall.over > 0 ? lastBall.over - 1 : 0;
      const balls = await Ball.find({ ...cycleFilter, over: targetOver }).select('totalRuns wicket').lean();
      const runs = balls.reduce((sum, b) => sum + b.totalRuns, 0);
      const wickets = balls.filter((b) => b.wicket).length;
      return {
        answer: `In over ${targetOver}, ${runs} run${runs === 1 ? '' : 's'} were scored with ${wickets} wicket${wickets === 1 ? '' : 's'}.`,
        grounded: true,
      };
    }

    default: {
      const qLower = question.toLowerCase();
      const firstNameAliases = {
        virat: 'kohli',
        rohit: 'sharma',
        shubman: 'gill',
        suryakumar: 'yadav',
        surya: 'yadav',
        hardik: 'pandya',
        jasprit: 'bumrah',
        ravindra: 'jadeja',
        kuldeep: 'yadav',
        travis: 'head',
        glenn: 'maxwell',
        pat: 'cummins',
        adam: 'zampa',
        josh: 'hazlewood',
        steve: 'smith',
        marcus: 'stoinis',
      };
      let normalizedQ = qLower;
      for (const [alias, surname] of Object.entries(firstNameAliases)) {
        if (normalizedQ.includes(alias) && !normalizedQ.includes(surname)) {
          normalizedQ += ` ${surname}`;
        }
      }

      if (/\bplaying\b|\bxi\b|\bsquad\b/.test(normalizedQ) && match?.squads) {
        const teamMap = {
          [match.teamA?.shortName || 'IND']: match.teamA?.name || 'India',
          [match.teamB?.shortName || 'AUS']: match.teamB?.name || 'Australia',
        };
        const allPlayers = Object.entries(match.squads).flatMap(([k, list]) =>
          (list || []).map((p) => ({ ...p, teamName: teamMap[k] || k }))
        );
        const matched = allPlayers.find((p) => {
          const nameLower = (p.name || '').toLowerCase();
          const parts = nameLower.replace(/\./g, ' ').split(/\s+/).filter((w) => w.length >= 3);
          return parts.some((part) => normalizedQ.includes(part));
        });
        if (matched) {
          const status = matched.inPlayingXI === false ? 'on the bench' : 'in the Playing XI';
          return {
            answer: `Yes, ${matched.name} is ${status} for ${matched.teamName} in this match.`,
            grounded: true,
          };
        }
      }

      // Direct player stats lookup across batting, bowling, and squad
      if (Array.isArray(match.inningsStats) || match.squads) {
        const matchName = (name = '') => {
          const parts = name.toLowerCase().replace(/\./g, ' ').split(/\s+/).filter((w) => w.length >= 3);
          return parts.some((part) => normalizedQ.includes(part));
        };

        let batEntry = null;
        let batTeam = null;
        let bowlEntry = null;
        let bowlTeam = null;

        for (const inn of match.inningsStats || []) {
          if (!batEntry) {
            const b = (inn.batting || []).find((row) => matchName(row.name));
            if (b) {
              batEntry = b;
              batTeam = inn.battingTeam;
            }
          }
          if (!bowlEntry) {
            const bw = (inn.bowling || []).find((row) => matchName(row.name));
            if (bw) {
              bowlEntry = bw;
              bowlTeam = inn.bowlingTeam;
            }
          }
        }

        if (batEntry || bowlEntry) {
          const parts = [];
          if (batEntry) {
            parts.push(
              `${batEntry.name} (${batTeam}) scored ${batEntry.runs} runs off ${batEntry.balls} balls (${batEntry.fours} fours, ${batEntry.sixes} sixes) — ${batEntry.out ? batEntry.dismissal || 'out' : 'not out'}`
            );
          }
          if (bowlEntry) {
            parts.push(
              `${batEntry ? 'Bowling: ' : `${bowlEntry.name} (${bowlTeam}) has not batted yet; bowling: `}${bowlEntry.overs} overs, ${bowlEntry.runs} runs, ${bowlEntry.wickets} wicket${bowlEntry.wickets === 1 ? '' : 's'}`
            );
          }
          return { answer: `${parts.join('. ')}.`, grounded: true };
        }

        const squadPlayers = Object.entries(match.squads || {}).flatMap(([teamName, list]) =>
          (list || []).map((p) => ({ ...p, teamName }))
        );
        const squadHit = squadPlayers.find((p) => matchName(p.name));
        if (squadHit) {
          return {
            answer: `${squadHit.name} (${squadHit.teamName}) has not batted or bowled yet in this match.`,
            grounded: true,
          };
        }
      }

      if (/\b(win|winning)\b.*\b(probab|percent|percentage|chance|chances|predict|prediction)\b|\b(probab|percent|percentage|chance|chances)\b.*\b(win|winning)\b/.test(normalizedQ)) {
        const sb = match.scoreboard || {};
        const runs = sb.runs || 0;
        const wickets = sb.wickets || 0;
        const legalBalls = sb.legalBalls || 0;
        const maxBalls = (match.maxOvers || 20) * 6;
        const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
        const teamAShort = match.teamA?.shortName || 'IND';
        const teamBShort = match.teamB?.shortName || 'AUS';
        const battingUpper = (match.battingTeam || '').toUpperCase();
        const battingIsA = battingUpper === teamAShort.toUpperCase() || battingUpper === (match.teamA?.name || 'India').toUpperCase();

        let battingProb = 50;
        if (match.status === 'completed') {
          const w = (match.winner || '').toLowerCase();
          battingProb = w.includes('tie') ? 50 : w.includes(battingUpper.toLowerCase()) ? 100 : 0;
        } else if ((match.currentInnings || 1) === 1) {
          const parRuns = (legalBalls / maxBalls) * 168;
          battingProb = clamp(Math.round(52 + (runs - parRuns) * 0.45 - wickets * 3.8), 10, 90);
        } else {
          const target = match.target || 168;
          const runsNeeded = Math.max(0, target - runs);
          const ballsLeft = Math.max(0, maxBalls - legalBalls);
          if (runsNeeded === 0) battingProb = 100;
          else if (ballsLeft === 0 || wickets >= 10) battingProb = 0;
          else {
            const rrr = (runsNeeded / ballsLeft) * 6;
            battingProb = clamp(Math.round(45 + (8.5 - rrr) * 5.2 + (10 - wickets) * 1.0), 3, 97);
          }
        }
        const indPct = battingIsA ? battingProb : 100 - battingProb;
        const ausPct = 100 - indPct;
        return {
          answer: `Win Probability: ${match.teamA?.name || 'India'} (${teamAShort}) ${indPct}% — ${match.teamB?.name || 'Australia'} (${teamBShort}) ${ausPct}%.`,
          grounded: true,
        };
      }

      // Check if the question is cricket/match-related; if so, answer using grounded live match context + AI
      const dynamicSquadMatch = Object.values(match.squads || {})
        .flat()
        .some((p) =>
          (p.name || '')
            .toLowerCase()
            .replace(/\./g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 3)
            .some((part) => qLower.includes(part))
        );
      const isMatchRelated =
        dynamicSquadMatch ||
        /\b(match|score|run|runs|wicket|wickets|over|overs|bat|batting|bowl|bowling|toss|target|win|winning|chase|striker|bowler|batter|player|india|ind|australia|aus|england|eng|south africa|sa|new zealand|nz|sri lanka|sl|bangladesh|ban|afghanistan|afg|west indies|wi|captain|keeper|squad|xi|boundary|four|six|extra|wide|noball|crr|rrr|rate|innings|venue|world cup|schedule|rohit|virat|kohli|sharma|gill|starc|bumrah|cummins|pandya|rahul|yadav|jadeja|siraj)\b/.test(
          qLower
        );
      if (!isMatchRelated) {
        return { answer: UNRELATED_QUESTION, grounded: false };
      }

      const sb = match.scoreboard || {};
      const tossText = match.toss?.completed
        ? `${match.toss.winner} won the toss and elected to ${match.toss.decision}.`
        : 'Toss pending.';
      const innSummaries = (match.inningsStats || []).map((inn) => {
        const bats = (inn.batting || [])
          .map((b) => `${b.name} ${b.runs}(${b.balls})${b.out ? '' : '*'}`)
          .join(', ');
        const bowls = (inn.bowling || [])
          .map((bw) => `${bw.name} ${bw.overs}-${bw.runs}-${bw.wickets}`)
          .join(', ');
        return `Innings ${inn.inningsNumber} (${inn.battingTeam} vs ${inn.bowlingTeam}): Batting [${bats || 'none'}] Bowling [${bowls || 'none'}]`;
      });
      const squadMeta = Object.keys(match.squads || {})
        .map((k) => {
          const list = (match.squads?.[k] || []).filter((p) => p.inPlayingXI !== false);
          if (!list.length) return '';
          const cap = list.find((p) => p.isCaptain)?.name;
          const wk = list.find((p) => p.isWicketKeeper)?.name;
          return `${k} XI (${list.map((p) => p.name).join(', ')}; C: ${cap || 'N/A'}, WK: ${wk || 'N/A'})`;
        })
        .filter(Boolean)
        .join(' | ');

      const summary = [
        `Match: ${match.title} (${match.status}, Innings ${match.currentInnings || 1}).`,
        `Toss: ${tossText}`,
        match.firstInningsScore?.runs != null && (match.currentInnings || 1) > 1
          ? `1st Innings: ${match.firstInningsScore.runs}/${match.firstInningsScore.wickets} (${match.firstInningsScore.overs} ov).`
          : '',
        `Batting: ${match.battingTeam} ${sb.runs ?? 0}/${sb.wickets ?? 0} (${sb.overs ?? '0.0'} ov, CRR ${sb.runRate ?? 0}).`,
        match.target ? `Target: ${match.target}.` : '',
        match.striker ? `Batters: ${match.striker}* & ${match.nonStriker || 'N/A'}. Bowler: ${match.currentBowler || 'N/A'}.` : '',
        match.winner ? `Result: ${match.winner}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      const fullContext = [summary, ...innSummaries, squadMeta].filter(Boolean).join('\n');

      if (/\b(toss)\b/.test(normalizedQ)) {
        return { answer: `Toss: ${tossText}`, grounded: true };
      }

      try {
        const aiReply = await geminiService.generateText({
          systemPrompt: `You are a concise, accurate cricket match assistant. Answer the user's question using ONLY these live match facts below. Keep answers to 1-2 sentences. Never invent, estimate, or extrapolate any score, statistic, or player. If the provided facts do not contain enough data to answer the question, reply exactly: "I don't have enough match data to answer that yet."\n\n${fullContext}`,
          userPrompt: question,
          priority: 'high',
        });
        if (aiReply && aiReply.trim()) {
          return { answer: aiReply.trim(), grounded: true };
        }
      } catch {
        // Fall back to deterministic live match summary when AI is unavailable
      }
      return { answer: summary, grounded: true };
    }
  }
}
