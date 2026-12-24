import Match from '../models/Match.js';
import Ball from '../models/Ball.js';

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

  if (/how\s+many\s+wickets|wickets\s+(?:have\s+)?fallen/.test(q)) {
    return { intent: 'wickets' };
  }

  if (/current\s+score|what\s+is\s+the\s+score|score\b/.test(q)) {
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
      const batting = currentInnStat?.batting || [];
      const found = batting.find((b) => regex.test(b.name));
      if (found) {
        return {
          answer: `${found.name} has scored ${found.runs} runs.`,
          grounded: true,
        };
      }
      const [agg] = await Ball.aggregate([
        { $match: { ...cycleFilter, batter: regex } },
        { $group: { _id: '$batter', runs: { $sum: '$batterRuns' } } },
      ]);
      if (!agg) return { answer: INSUFFICIENT_DATA, grounded: true };
      return {
        answer: `${agg._id} has scored ${agg.runs} runs.`,
        grounded: true,
      };
    }

    case 'bowler_wickets': {
      const regex = new RegExp(escapeRegex(parsed.player), 'i');
      const balls = await Ball.find({ ...cycleFilter, bowler: regex }).select('bowler wicket').lean();
      if (balls.length === 0) return { answer: INSUFFICIENT_DATA, grounded: true };
      const wickets = balls.filter((b) => b.wicket).length;
      return {
        answer: `${balls[0].bowler} has taken ${wickets} wicket${wickets === 1 ? '' : 's'}.`,
        grounded: true,
      };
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
        const allPlayers = [
          ...(match.squads.IND || []).map((p) => ({ ...p, teamName: match.teamA?.name || 'India' })),
          ...(match.squads.AUS || []).map((p) => ({ ...p, teamName: match.teamB?.name || 'Australia' })),
        ];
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

      // Direct player stats lookup from inningsStats if a player name is mentioned
      if (Array.isArray(match.inningsStats)) {
        for (const inn of match.inningsStats) {
          const batMatch = (inn.batting || []).find((b) => {
            const parts = (b.name || '').toLowerCase().replace(/\./g, ' ').split(/\s+/).filter((w) => w.length >= 3);
            return parts.some((part) => normalizedQ.includes(part));
          });
          if (batMatch) {
            return {
              answer: `${batMatch.name} (${inn.battingTeam}) scored ${batMatch.runs} runs off ${batMatch.balls} balls (${batMatch.fours} fours, ${batMatch.sixes} sixes) — ${batMatch.out ? batMatch.dismissal || 'out' : 'not out'}.`,
              grounded: true,
            };
          }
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
      const isMatchRelated =
        /\b(match|score|run|runs|wicket|wickets|over|overs|bat|batting|bowl|bowling|toss|target|win|winning|chase|striker|bowler|batter|player|india|ind|australia|aus|captain|keeper|squad|xi|boundary|four|six|extra|wide|noball|crr|rrr|rate|innings|rohit|virat|kohli|sharma|gill|starc|bumrah|cummins|pandya|rahul|yadav|jadeja|siraj|head|marsh|smith|maxwell|stoinis|zampa|hazlewood)\b/.test(
          qLower
        );
      if (!isMatchRelated) {
        return { answer: UNRELATED_QUESTION, grounded: false };
      }

      const sb = match.scoreboard || {};
      const tossText = match.toss?.completed
        ? `${match.toss.winner} won the toss and elected to ${match.toss.decision}.`
        : 'Toss pending.';
      const summary = [
        `Match: ${match.title} (${match.status}, Innings ${match.currentInnings || 1}).`,
        `Toss: ${tossText}`,
        `Batting: ${match.battingTeam} ${sb.runs ?? 0}/${sb.wickets ?? 0} (${sb.overs ?? '0.0'} ov, CRR ${sb.runRate ?? 0}).`,
        match.target ? `Target: ${match.target}.` : '',
        match.striker ? `Batters: ${match.striker}* & ${match.nonStriker || 'N/A'}. Bowler: ${match.currentBowler || 'N/A'}.` : '',
        match.winner ? `Result: ${match.winner}.` : '',
      ]
        .filter(Boolean)
        .join(' ');

      try {
        const aiReply = await generateText(
          `You are a concise cricket match assistant. Answer the user's question ONLY using these verified live match facts. If the question is not about cricket or this match, reply exactly: "${UNRELATED_QUESTION}"\n\nFacts: ${summary}\n\nQuestion: ${question}`,
          { maxTokens: 120, temperature: 0.2 }
        );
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
