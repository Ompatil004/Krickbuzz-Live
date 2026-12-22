import { useState } from 'react';

function getBadge(ball) {
  if (ball.wicket) {
    return { label: 'W', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
  }
  if (ball.batterRuns === 6) {
    return { label: '6', cls: 'bg-blue-500/25 text-blue-300 border-blue-500/50' };
  }
  if (ball.batterRuns === 4) {
    return { label: '4', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
  }
  if (ball.extraType) {
    return {
      label: `${ball.totalRuns}${ball.extraType === 'wide' ? 'wd' : ball.extraType === 'noball' ? 'nb' : ball.extraType === 'bye' ? 'b' : 'lb'}`,
      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    };
  }
  return {
    label: String(ball.totalRuns),
    cls: 'bg-slate-800 text-slate-200 border-slate-700',
  };
}

export default function BallFeed({ balls = [], loading, error, pageSize = 15 }) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);
  const visible = ordered.slice(0, visibleCount);
  const hasMore = ordered.length > visibleCount;

  return (
    <section
      aria-label="Ball-by-ball Commentary"
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h2 className="text-base font-semibold text-slate-100">Ball-by-Ball</h2>
        <span className="text-xs text-slate-400">
          Showing {visible.length} of {balls.length} deliveries
        </span>
      </div>

      {loading && (
        <p className="py-6 text-center text-sm text-slate-400">Loading deliveries...</p>
      )}

      {!loading && error && (
        <p className="py-6 text-center text-sm text-rose-400">{error}</p>
      )}

      {!loading && !error && ordered.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-400">
          Waiting for the first delivery...
        </p>
      )}

      {!loading && !error && visible.length > 0 && (
        <>
          <ul className="mt-3 space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {visible.map((ball) => {
              const badge = getBadge(ball);
              return (
                <li
                  key={ball.seq}
                  className="rounded-lg border border-slate-800/90 bg-slate-950/60 p-3 flex items-start gap-3"
                >
                  <span
                    className={`shrink-0 inline-flex items-center justify-center min-w-[2.25rem] h-8 px-2 rounded-md border text-xs font-bold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                      <span className="font-semibold text-slate-200">
                        Ov {ball.over}.{ball.ballInOver} • {ball.bowler} to {ball.batter}
                      </span>
                      <span>#{ball.seq}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-300">
                      {ball.commentary
                        ? ball.commentary
                        : ball.wicket
                          ? `WICKET! ${ball.batter} is out (${ball.wicketType || 'out'}).`
                          : `${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} scored.`}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          {hasMore && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + pageSize)}
                className="px-4 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-xs font-semibold text-slate-200 transition"
              >
                Load More ({ordered.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
