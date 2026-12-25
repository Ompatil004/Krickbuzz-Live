import { z } from 'zod';
import Match from '../models/Match.js';
import { geminiService } from './geminiService.js';
import { matchHub } from '../websocket/matchHub.js';

const highlightsArraySchema = z.array(z.string().trim().min(1).max(200)).length(3);

/**
 * Generates 3 grounded deterministic innings highlights strictly from stored stats.
 */
export function buildDeterministicHighlights(innStat, match, inningsNumber) {
  const battingTeam = innStat?.battingTeam || match?.battingTeam || 'IND';
  const isInn1 = inningsNumber === 1;
  const runs = isInn1
    ? match?.firstInningsScore?.runs ??
      (innStat?.batting || []).reduce((sum, b) => sum + (b.runs || 0), 0) + (innStat?.extras?.total || 0)
    : match?.scoreboard?.runs ?? 0;
  const wickets = isInn1
    ? match?.firstInningsScore?.wickets ?? (innStat?.batting || []).filter((b) => b.out).length
    : match?.scoreboard?.wickets ?? 0;
  const overs = isInn1
    ? match?.firstInningsScore?.overs || '20.0'
    : match?.scoreboard?.overs || '20.0';

  const h1 =
    isInn1 && match?.target
      ? `${battingTeam} posted ${runs}/${wickets} in ${overs} overs, setting a target of ${match.target}.`
      : match?.winner
      ? `${battingTeam} finished on ${runs}/${wickets} in ${overs} overs — ${match.winner}.`
      : `${battingTeam} posted ${runs}/${wickets} in ${overs} overs.`;

  const sortedBatters = [...(innStat?.batting || [])].sort(
    (a, b) => (b.runs || 0) - (a.runs || 0) || (a.balls || 0) - (b.balls || 0)
  );
  const topBatter = sortedBatters[0];
  const h2 = topBatter
    ? `Top batter: ${topBatter.name} scored ${topBatter.runs} off ${topBatter.balls} balls (${topBatter.fours || 0} fours, ${topBatter.sixes || 0} sixes).`
    : `${battingTeam} batted cleanly across ${overs} overs.`;

  const sortedBowlers = [...(innStat?.bowling || [])].sort(
    (a, b) => (b.wickets || 0) - (a.wickets || 0) || (a.runs || 0) - (b.runs || 0)
  );
  const topBowler = sortedBowlers[0];
  const h3 = topBowler
    ? `Bowling leader: ${topBowler.name} returned ${topBowler.wickets}/${topBowler.runs} in ${topBowler.overs} overs.`
    : `Extras conceded in the innings totaled ${innStat?.extras?.total || 0}.`;

  return [h1, h2, h3];
}

function parseHighlightsJson(raw) {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  return highlightsArraySchema.parse(parsed);
}

/**
 * Generates and persists a 3-highlight innings summary when an innings ends (G2).
 * Uses AI grounded solely in inningsStats, falling back to deterministic highlights.
 */
export async function generateInningsSummary(matchId, inningsNumber, matchSnapshot = null) {
  try {
    const match = matchSnapshot || (await Match.findOne({ matchId }).lean());
    if (!match) return null;

    const innStat = (match.inningsStats || []).find(
      (i) => i.inningsNumber === inningsNumber
    );
    if (!innStat) return null;

    const cycleId = match.matchCycleId || 1;
    const isInn1 = inningsNumber === 1;
    const runs = isInn1 ? match.firstInningsScore?.runs ?? 0 : match.scoreboard?.runs ?? 0;
    const wickets = isInn1
      ? match.firstInningsScore?.wickets ?? 0
      : match.scoreboard?.wickets ?? 0;
    const overs = isInn1
      ? match.firstInningsScore?.overs || '20.0'
      : match.scoreboard?.overs || '20.0';
    const scoreText = `${runs}/${wickets} (${overs} ov)`;

    const factsPayload = {
      inningsNumber,
      battingTeam: innStat.battingTeam,
      bowlingTeam: innStat.bowlingTeam,
      score: scoreText,
      target: isInn1 ? match.target : null,
      winner: inningsNumber === 2 ? match.winner : null,
      topBatters: [...(innStat.batting || [])]
        .sort((a, b) => (b.runs || 0) - (a.runs || 0))
        .slice(0, 4),
      topBowlers: [...(innStat.bowling || [])]
        .sort((a, b) => (b.wickets || 0) - (a.wickets || 0) || (a.runs || 0) - (b.runs || 0))
        .slice(0, 4),
      extras: innStat.extras || { total: 0 },
    };

    let highlights;
    let generatedBy = 'fallback';
    try {
      const raw = await geminiService.generateText({
        systemPrompt:
          'You summarize a completed cricket innings. Return ONLY a JSON array of exactly 3 concise highlight strings based strictly on the provided JSON facts. Never invent players or numbers.',
        userPrompt: `Innings facts:\n${JSON.stringify(factsPayload)}`,
        priority: 'high',
      });
      highlights = parseHighlightsJson(raw);
      generatedBy = 'ai';
    } catch {
      highlights = buildDeterministicHighlights(innStat, match, inningsNumber);
    }

    const summary = {
      inningsNumber,
      battingTeam: innStat.battingTeam,
      scoreText,
      highlights,
      generatedBy,
    };

    await Match.updateOne(
      {
        matchId,
        matchCycleId: cycleId,
        'inningsSummaries.inningsNumber': { $ne: inningsNumber },
      },
      {
        $push: { inningsSummaries: summary },
      }
    ).catch(() => {});

    matchHub.broadcastInningsSummary(matchId, summary);
    return summary;
  } catch (err) {
    console.error(
      `[InningsSummary] Failed for match "${matchId}" innings ${inningsNumber}:`,
      err.message
    );
    return null;
  }
}
