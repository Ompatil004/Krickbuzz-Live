export default function SquadsTab({ match }) {
  const squads = match?.squads || {};
  const teams = [
    { key: 'IND', title: 'INDIA Playing XI', flag: '🇮🇳' },
    { key: 'AUS', title: 'AUSTRALIA Playing XI', flag: '🇦🇺' },
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {teams.map((team) => {
        const players = squads[team.key] || [];
        return (
          <div
            key={team.key}
            className="rounded-xl border border-slate-800 bg-slate-900/70 p-4"
          >
            <h3 className="text-sm font-semibold text-slate-100 border-b border-slate-800 pb-2.5 flex items-center gap-2">
              <span>{team.flag}</span>
              <span>{team.title}</span>
            </h3>
            {players.length === 0 ? (
              <p className="py-4 text-xs text-slate-400">Squad data unavailable.</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-800/60">
                {players.map((p) => (
                  <li
                    key={p.name}
                    className="py-2 flex items-center justify-between text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-5">{p.battingOrder}.</span>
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
            )}
          </div>
        );
      })}
    </div>
  );
}
