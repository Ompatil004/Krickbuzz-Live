import TeamFlag from './TeamFlag';

export default function SquadsTab({ match }) {
  const squads = match?.squads || {};
  const teamA = match?.teamA || { name: 'India', shortName: 'IND' };
  const teamB = match?.teamB || { name: 'Australia', shortName: 'AUS' };
  const teamAKey = String(teamA.shortName || 'IND').toUpperCase();
  const teamBKey = String(teamB.shortName || 'AUS').toUpperCase();

  const teams = [
    { key: teamAKey, name: teamA.name || 'India', title: `${(teamA.name || 'INDIA').toUpperCase()} Squad (15)` },
    { key: teamBKey, name: teamB.name || 'Australia', title: `${(teamB.name || 'AUSTRALIA').toUpperCase()} Squad (15)` },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-400">
        World Cup Roster — Showing selected Playing XI (11) and remaining squad members (4).
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {teams.map((team) => {
          const players = squads[team.key] || [];
          const playingXI = players.filter((p) => p.inPlayingXI !== false);
          const bench = players.filter((p) => p.inPlayingXI === false);

          return (
            <div
              key={team.key}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-4"
            >
              <h3 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-2.5 flex items-center gap-2.5">
                <TeamFlag
                  shortName={team.key}
                  name={team.name}
                  className="w-6 h-6 rounded-full object-cover border border-white/20 shrink-0"
                />
                <span>{team.title}</span>
              </h3>

              {players.length === 0 ? (
                <p className="py-4 text-xs text-slate-400">Squad data unavailable.</p>
              ) : (
                <>
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-1.5">
                      Playing XI ({playingXI.length})
                    </h4>
                    <ul className="divide-y divide-slate-800/60">
                      {playingXI.map((p, idx) => (
                        <li
                          key={p.name}
                          className="py-2 flex items-center justify-between text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500 w-5">
                              {p.battingOrder || idx + 1}.
                            </span>
                            <span className="font-medium text-slate-200">{p.name}</span>
                            {p.isCaptain && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-semibold">
                                C
                              </span>
                            )}
                            {p.isWicketkeeper && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                                WK
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-slate-400">{p.role}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {bench.length > 0 && (
                    <div className="pt-2 border-t border-slate-800">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                        Bench ({bench.length})
                      </h4>
                      <ul className="divide-y divide-slate-800/40">
                        {bench.map((p) => (
                          <li
                            key={p.name}
                            className="py-1.5 flex items-center justify-between text-xs text-slate-400"
                          >
                            <span>{p.name}</span>
                            <span>{p.role}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
