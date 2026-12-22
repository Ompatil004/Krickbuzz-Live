function getOverBallStyle(ball) {
  if (ball.wicket) return 'bg-rose-600 text-white border-rose-500';
  if (ball.batterRuns === 6) return 'bg-blue-600 text-white border-blue-500';
  if (ball.batterRuns === 4) return 'bg-emerald-600 text-white border-emerald-500';
  if (ball.extraType) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  return 'bg-slate-800 text-slate-200 border-slate-700';
}

function getOverBallText(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return 'WD';
  if (ball.extraType === 'noball') return 'NB';
  if (ball.extraType === 'bye') return `${ball.totalRuns}B`;
  if (ball.extraType === 'legbye') return `${ball.totalRuns}LB`;
  return String(ball.totalRuns);
}

export default function LiveStats({ match, balls = [] }) {
  if (!match) return null;

  const currentInnings = match.currentInnings || 1;
  const innStat = (match.inningsStats || []).find((i) => i.inningsNumber === currentInnings);
  const battingRows = innStat?.batting || [];
  const bowlingRows = innStat?.bowling || [];

  const strikerName = match.striker;
  const nonStrikerName = match.nonStriker;
  const bowlerName = match.currentBowler;

  const strikerStat = battingRows.find((b) => b.name === strikerName) || {
    name: strikerName || 'Batter 1',
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
  };
  const nonStrikerStat = battingRows.find((b) => b.name === nonStrikerName) || {
    name: nonStrikerName || 'Batter 2',
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
  };
  const bowlerStat = bowlingRows.find((b) => b.name === bowlerName) || {
    name: bowlerName || 'Bowler',
    overs: '0.0',
    maidens: 0,
    runs: 0,
    wickets: 0,
    balls: 0,
  };

  const currentOverNum = Math.floor((match.scoreboard?.legalBalls || 0) / 6);
  const thisOverBalls = balls.filter(
    (b) => b.innings === currentInnings && b.over === currentOverNum
  );

  const calcSR = (r, b) => (b > 0 ? ((r / b) * 100).toFixed(1) : '0.0');
  const calcEcon = (r, b) => (b > 0 ? (r / (b / 6)).toFixed(2) : '0.00');

  return (
    <div className="space-y-4">
      {/* This Over */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          This Over (Ov {currentOverNum + 1})
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {thisOverBalls.length === 0 ? (
            <span className="text-xs text-slate-500">New over starting...</span>
          ) : (
            thisOverBalls.map((ball) => (
              <span
                key={ball.seq}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-full border text-xs font-bold transition-transform ${getOverBallStyle(
                  ball
                )}`}
              >
                {getOverBallText(ball)}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Current Batsmen & Bowler */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            Current Batsmen
          </h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-800">
                <th className="py-1.5 text-left font-medium">Batter</th>
                <th className="py-1.5 text-right font-medium">R</th>
                <th className="py-1.5 text-right font-medium">B</th>
                <th className="py-1.5 text-right font-medium">4s</th>
                <th className="py-1.5 text-right font-medium">6s</th>
                <th className="py-1.5 text-right font-medium">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {[
                { ...strikerStat, isStriker: true },
                { ...nonStrikerStat, isStriker: false },
              ].map((b) => (
                <tr key={b.name} className="text-slate-200">
                  <td className="py-2 font-medium">
                    {b.name}
                    {b.isStriker && <span className="text-emerald-400 ml-1">*</span>}
                  </td>
                  <td className="py-2 text-right font-bold text-white">{b.runs}</td>
                  <td className="py-2 text-right text-slate-400">{b.balls}</td>
                  <td className="py-2 text-right text-slate-400">{b.fours}</td>
                  <td className="py-2 text-right text-slate-400">{b.sixes}</td>
                  <td className="py-2 text-right text-slate-300">{calcSR(b.runs, b.balls)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            Current Bowler
          </h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-800">
                <th className="py-1.5 text-left font-medium">Bowler</th>
                <th className="py-1.5 text-right font-medium">O</th>
                <th className="py-1.5 text-right font-medium">M</th>
                <th className="py-1.5 text-right font-medium">R</th>
                <th className="py-1.5 text-right font-medium">W</th>
                <th className="py-1.5 text-right font-medium">ECON</th>
              </tr>
            </thead>
            <tbody>
              <tr className="text-slate-200">
                <td className="py-2.5 font-medium">{bowlerStat.name}</td>
                <td className="py-2.5 text-right text-slate-300">{bowlerStat.overs}</td>
                <td className="py-2.5 text-right text-slate-400">{bowlerStat.maidens}</td>
                <td className="py-2.5 text-right text-slate-300">{bowlerStat.runs}</td>
                <td className="py-2.5 text-right font-bold text-emerald-400">
                  {bowlerStat.wickets}
                </td>
                <td className="py-2.5 text-right text-slate-300">
                  {calcEcon(bowlerStat.runs, bowlerStat.balls)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
