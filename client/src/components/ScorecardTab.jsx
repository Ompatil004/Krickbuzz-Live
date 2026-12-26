import { useState } from 'react';

export default function ScorecardTab({ match }) {
  const [selectedInnings, setSelectedInnings] = useState(match?.currentInnings || 1);

  if (!match) return null;

  const innStat = (match.inningsStats || []).find(
    (i) => i.inningsNumber === selectedInnings
  );

  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBShort = match.teamB?.shortName || 'AUS';
  const teamKey = innStat?.battingTeam || (selectedInnings === 1 ? teamAShort : teamBShort);
  const squad = (match.squads?.[teamKey] || []).filter((p) => p.inPlayingXI !== false);

  const rawBatting = innStat?.batting || [];
  const activeCreaseNames =
    innStat && selectedInnings === (match.currentInnings || 1) && match.status === 'live'
      ? [match.striker, match.nonStriker].filter(Boolean)
      : [];

  const displayBatting = [...rawBatting];
  for (const creaseName of activeCreaseNames) {
    if (!displayBatting.some((b) => b.name === creaseName)) {
      displayBatting.push({
        name: creaseName,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        dismissal: 'not out',
      });
    }
  }

  const battedNames = new Set(displayBatting.map((b) => b.name));
  const didNotBat = squad.filter((p) => !battedNames.has(p.name)).map((p) => p.name);

  const calcSR = (r, b) => (b > 0 ? ((r / b) * 100).toFixed(1) : '0.0');
  const calcEcon = (r, b) => (b > 0 ? (r / (b / 6)).toFixed(2) : '0.00');

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {[1, 2].map((num) => {
          const innObj = (match.inningsStats || []).find((i) => i.inningsNumber === num);
          const labelTeam =
            innObj?.battingTeam ||
            (num === 1
              ? match.firstInningsScore?.battingTeam ||
                (match.currentInnings === 1 ? match.battingTeam : match.bowlingTeam) ||
                teamAShort
              : (match.currentInnings === 2 ? match.battingTeam : match.bowlingTeam) || teamBShort);
          return (
            <button
              key={num}
              type="button"
              onClick={() => setSelectedInnings(num)}
              className={`px-4 py-2 rounded-lg text-xs font-semibold border transition ${
                selectedInnings === num
                  ? 'bg-[#00E676] border-[#00E676] text-[#05120B]'
                  : 'bg-[#0B141D] border-white/[0.08] text-[#A8B3C2] hover:border-white/20'
              }`}
            >
              {labelTeam} - {num === 1 ? '1st' : '2nd'} Innings
            </button>
          );
        })}
      </div>

      {!innStat ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-6 text-center text-sm text-slate-400">
          Innings {selectedInnings} has not started yet.
        </div>
      ) : (
        <div className="space-y-4">
          {(() => {
            const summary = (match.inningsSummaries || []).find(
              (s) => s.inningsNumber === selectedInnings
            );
            if (!summary || !summary.highlights?.length) return null;
            return (
              <div
                aria-label="AI Innings Summary"
                className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.07] p-4"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="text-sm font-semibold text-emerald-300">
                    Innings Highlights ({summary.battingTeam} — {summary.scoreText})
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-[#00E676]">
                    {summary.generatedBy === 'ai' ? 'AI Summary' : 'Match Summary'}
                  </span>
                </div>
                <ul className="space-y-1.5 text-xs sm:text-sm text-slate-200 list-disc pl-5">
                  {summary.highlights.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            );
          })()}

          {/* Batting Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-100 mb-3">Batting</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-slate-800">
                  <th className="py-2 text-left font-medium">Batter</th>
                  <th className="py-2 text-right font-medium">R</th>
                  <th className="py-2 text-right font-medium">B</th>
                  <th className="py-2 text-right font-medium">4s</th>
                  <th className="py-2 text-right font-medium">6s</th>
                  <th className="py-2 text-right font-medium">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {displayBatting.map((b) => (
                  <tr key={b.name} className="text-slate-200">
                    <td className="py-2 pr-3">
                      <div className="font-medium">{b.name}</div>
                      <div className="text-xs text-slate-400">{b.dismissal}</div>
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

            {innStat.extras && (
              <div className="mt-3 pt-3 border-t border-slate-800 text-xs text-slate-400 flex flex-wrap justify-between gap-2">
                <span>
                  Extras: <strong className="text-slate-200">{innStat.extras.total}</strong> (w{' '}
                  {innStat.extras.wides}, nb {innStat.extras.noballs}, b {innStat.extras.byes}, lb{' '}
                  {innStat.extras.legbyes})
                </span>
                {didNotBat.length > 0 && (
                  <span>Did not bat: {didNotBat.join(', ')}</span>
                )}
              </div>
            )}
          </div>

          {/* Bowling Table */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold text-slate-100 mb-3">Bowling</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-slate-400 border-b border-slate-800">
                  <th className="py-2 text-left font-medium">Bowler</th>
                  <th className="py-2 text-right font-medium">O</th>
                  <th className="py-2 text-right font-medium">M</th>
                  <th className="py-2 text-right font-medium">R</th>
                  <th className="py-2 text-right font-medium">W</th>
                  <th className="py-2 text-right font-medium">ECON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {innStat.bowling.map((b) => (
                  <tr key={b.name} className="text-slate-200">
                    <td className="py-2 font-medium">{b.name}</td>
                    <td className="py-2 text-right text-slate-300">{b.overs}</td>
                    <td className="py-2 text-right text-slate-400">{b.maidens}</td>
                    <td className="py-2 text-right text-slate-300">{b.runs}</td>
                    <td className="py-2 text-right font-bold text-emerald-400">{b.wickets}</td>
                    <td className="py-2 text-right text-slate-300">{calcEcon(b.runs, b.balls)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
