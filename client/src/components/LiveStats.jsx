export default function LiveStats({ match }) {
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

  const calcSR = (r, b) => (b > 0 ? ((r / b) * 100).toFixed(1) : '0.0');
  const calcEcon = (r, b) => (b > 0 ? (r / (b / 6)).toFixed(2) : '0.00');

  return (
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
  );
}
