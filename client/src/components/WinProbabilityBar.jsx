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

export default function WinProbabilityBar({ match, balls = [] }) {
  if (!match) return null;

  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBShort = match.teamB?.shortName || 'AUS';
  const { teamA, teamB } = calculateWinProbability(match);
  const leadingTeam = teamA >= teamB ? teamAShort : teamBShort;
  const leadingPct = Math.max(teamA, teamB);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 0.72; // 260-degree broadcast arc
  const arcLength = circumference * arcFraction;
  const filledLength = arcLength * (teamA / 100);

  // Build real over-by-over probability trend from actual current-cycle deliveries
  const cycleBalls = balls.filter(
    (b) => !match.matchCycleId || !b.matchCycleId || b.matchCycleId === match.matchCycleId
  );
  const currentInnings = match.currentInnings || 1;
  const innBalls = cycleBalls
    .filter((b) => (b.innings ?? currentInnings) === currentInnings)
    .sort((a, b) => a.seq - b.seq);

  const trendPoints = [50];
  let cumRuns = 0;
  let cumWickets = 0;
  let cumLegal = 0;
  for (let i = 0; i < innBalls.length; i += 1) {
    const b = innBalls[i];
    cumRuns += b.totalRuns || 0;
    if (b.wicket) cumWickets += 1;
    if (!b.extraType || b.extraType === 'bye' || b.extraType === 'legbye') {
      cumLegal += 1;
    }
    if (cumLegal > 0 && (cumLegal % 6 === 0 || i === innBalls.length - 1)) {
      const snap = calculateWinProbability({
        ...match,
        status: 'live',
        scoreboard: { runs: cumRuns, wickets: cumWickets, legalBalls: cumLegal },
      });
      trendPoints.push(snap.teamA);
    }
  }
  if (trendPoints.length === 1) trendPoints.push(teamA);

  const w = 240;
  const h = 44;
  const stepX = trendPoints.length > 1 ? w / (trendPoints.length - 1) : w;
  const coords = trendPoints.map((pt, idx) => `${(idx * stepX).toFixed(1)},${(h - (pt / 100) * h).toFixed(1)}`);
  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${w},${h} L 0,${h} Z`;

  return (
    <section
      aria-label="Win Probability"
      className="kb-card rounded-2xl p-4 sm:p-5 h-full flex flex-col justify-between gap-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Win Probability</h2>
        <span className="text-[11px] text-[#A8B3C2]">Live</span>
      </div>

      <div className="flex items-center justify-between gap-2 py-1">
        <div className="text-left shrink-0">
          <div className="text-sm font-bold text-[#00E676]">{teamA}%</div>
          <div className="text-[11px] font-semibold text-[#A8B3C2]">{teamAShort}</div>
        </div>

        <div className="relative flex items-center justify-center">
          <svg width="136" height="116" viewBox="0 0 136 124" aria-hidden="true">
            <g transform="rotate(140 68 64)">
              <circle
                cx="68"
                cy="64"
                r={radius}
                fill="none"
                stroke="#f59e0b"
                strokeOpacity="0.35"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={`${arcLength} ${circumference}`}
              />
              <circle
                cx="68"
                cy="64"
                r={radius}
                fill="none"
                stroke="#00E676"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={`${filledLength} ${circumference}`}
                className="transition-all duration-500 drop-shadow-[0_0_8px_rgba(0,230,118,0.5)]"
              />
            </g>
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
            <div className="text-2xl font-extrabold text-white leading-none">{leadingPct}%</div>
            <div className="text-[11px] font-semibold text-[#00E676] mt-1">{leadingTeam} Win</div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <div className="text-sm font-bold text-amber-300">{teamB}%</div>
          <div className="text-[11px] font-semibold text-[#A8B3C2]">{teamBShort}</div>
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

      {/* Over-by-Over Momentum Sparkline */}
      <div className="pt-2 border-t border-white/[0.06]">
        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-11 overflow-visible"
          aria-label="Win probability trend"
        >
          <defs>
            <linearGradient id="kbWinGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#00E676" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#00E676" stopOpacity="0.0" />
            </linearGradient>
          </defs>
          <line x1="0" y1={h / 2} x2={w} y2={h / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
          <path d={areaPath} fill="url(#kbWinGrad)" />
          <path d={linePath} fill="none" stroke="#00E676" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </section>
  );
}
