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
  const battingUpper = (match.battingTeam || '').toUpperCase();
  const teamAUpper = teamAShort.toUpperCase();
  const teamBUpper = teamBShort.toUpperCase();
  const firstInnTeam = (match.firstInningsScore?.battingTeam || '').toUpperCase();

  let battingIsA =
    battingUpper === teamAUpper ||
    battingUpper === (match.teamA?.name || 'India').toUpperCase();

  if (currentInnings === 2 && !battingUpper && firstInnTeam) {
    battingIsA = firstInnTeam !== teamAUpper;
  }
  if (currentInnings === 2 && battingUpper === teamBUpper) {
    battingIsA = false;
  }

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
  const leadingTeam = teamA >= teamB ? teamAShort : teamBShort;
  const leadingPct = Math.max(teamA, teamB);
  const radius = 32;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (teamA / 100) * circumference;

  return (
    <section
      aria-label="Win Probability"
      className="kb-card rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between gap-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Win Probability</h2>
        <span className="text-[11px] text-[#A8B3C2]">Live</span>
      </div>

      <div className="flex items-center justify-center gap-4 py-1">
        <svg width="108" height="108" viewBox="0 0 80 80" className="-rotate-90 shrink-0" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="7"
            strokeOpacity="0.35"
          />
          <circle
            cx="40"
            cy="40"
            r={radius}
            fill="none"
            stroke="#00E676"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-500"
          />
        </svg>
        <div>
          <div className="text-2xl font-extrabold text-white leading-tight">{leadingPct}%</div>
          <div className="text-xs font-semibold text-[#00E676]">{leadingTeam} Win</div>
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
          <span className="text-[#00E676]">
            {teamAShort} <span className="text-white">{teamA}%</span>
          </span>
          <span className="text-amber-300">
            <span className="text-white">{teamB}%</span> {teamBShort}
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex">
          <div
            className="h-full bg-gradient-to-r from-[#00C853] to-[#00E676] transition-all duration-500"
            style={{ width: `${teamA}%` }}
          />
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-amber-500 transition-all duration-500"
            style={{ width: `${teamB}%` }}
          />
        </div>
      </div>
    </section>
  );
}
