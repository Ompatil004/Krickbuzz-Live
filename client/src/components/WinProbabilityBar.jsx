function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function calculateWinProbability(match) {
  if (!match) return { teamA: 50, teamB: 50 };

  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBShort = match.teamB?.shortName || 'AUS';

  if (match.status === 'completed') {
    const winner = (match.winner || '').toLowerCase();
    if (winner.includes('tied') || winner.includes('tie')) {
      return { teamA: 50, teamB: 50 };
    }
    if (winner.includes(teamAShort.toLowerCase()) || winner.includes((match.teamA?.name || 'india').toLowerCase())) {
      return { teamA: 100, teamB: 0 };
    }
    if (winner.includes(teamBShort.toLowerCase()) || winner.includes((match.teamB?.name || 'australia').toLowerCase())) {
      return { teamA: 0, teamB: 100 };
    }
  }

  const sb = match.scoreboard || {};
  const runs = sb.runs || 0;
  const wickets = sb.wickets || 0;
  const legalBalls = sb.legalBalls || 0;
  const maxBalls = (match.maxOvers || 20) * 6;
  const currentInnings = match.currentInnings || 1;
  const battingIsA =
    match.battingTeam === teamAShort ||
    match.battingTeam === (match.teamA?.name || 'India');

  let battingProb = 50;

  if (currentInnings === 1) {
    const parRuns = (legalBalls / maxBalls) * 168;
    const runDiff = runs - parRuns;
    const wicketPenalty = wickets * 3.8;
    battingProb = clamp(Math.round(52 + runDiff * 0.45 - wicketPenalty), 10, 90);
  } else {
    const target = match.target || 168;
    const runsNeeded = Math.max(0, target - runs);
    const ballsLeft = Math.max(0, maxBalls - legalBalls);

    if (runsNeeded === 0) {
      battingProb = 100;
    } else if (ballsLeft === 0 || wickets >= 10) {
      battingProb = 0;
    } else {
      const rrr = (runsNeeded / ballsLeft) * 6;
      const wicketBonus = (10 - wickets) * 2.5;
      // Par RRR in T20 is ~8.5
      const rrrAdvantage = (8.5 - rrr) * 5.2;
      battingProb = clamp(Math.round(45 + rrrAdvantage + wicketBonus * 0.4), 3, 97);
    }
  }

  return battingIsA
    ? { teamA: battingProb, teamB: 100 - battingProb }
    : { teamA: 100 - battingProb, teamB: battingProb };
}

export default function WinProbabilityBar({ match }) {
  if (!match) return null;

  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBShort = match.teamB?.shortName || 'AUS';
  const { teamA, teamB } = calculateWinProbability(match);

  return (
    <div className="mt-4 pt-3 border-t border-slate-800/70">
      <div className="flex items-center justify-between text-[11px] font-semibold mb-1.5">
        <span className="text-sky-300">
          {teamAShort} <span className="text-slate-100">{teamA}%</span>
        </span>
        <span className="uppercase tracking-wider text-slate-500 text-[10px]">
          Win Probability
        </span>
        <span className="text-amber-300">
          <span className="text-slate-100">{teamB}%</span> {teamBShort}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden flex">
        <div
          className="h-full bg-gradient-to-r from-sky-500 to-sky-400 transition-all duration-500"
          style={{ width: `${teamA}%` }}
        />
        <div
          className="h-full bg-gradient-to-r from-amber-400 to-amber-500 transition-all duration-500"
          style={{ width: `${teamB}%` }}
        />
      </div>
    </div>
  );
}
