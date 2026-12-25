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

function pickVariant(variants, seq = 0) {
  return variants[Math.abs(seq) % variants.length];
}

function formatFallbackCommentary(ball) {
  const seq = ball.seq || 0;
  if (ball.wicket) {
    const dismissalText =
      ball.wicketType === 'runout' ? 'run out' : ball.wicketType || 'out';
    return pickVariant(
      [
        `WICKET! ${ball.batter} departs (${dismissalText}) off ${ball.bowler}.`,
        `OUT! ${ball.bowler} strikes — ${ball.batter} has to walk back (${dismissalText}).`,
        `Big breakthrough! ${ball.bowler} removes ${ball.batter} (${dismissalText}).`,
      ],
      seq
    );
  }
  if (ball.extraType === 'wide') {
    return pickVariant(
      [
        `Wide ball from ${ball.bowler}. Extra run added.`,
        `Straying down the leg side by ${ball.bowler}, called wide.`,
      ],
      seq
    );
  }
  if (ball.extraType === 'noball') {
    return `No-ball! ${ball.bowler} oversteps, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} added.`;
  }
  if (ball.batterRuns === 6) {
    return pickVariant(
      [
        `SIX! Massive hit by ${ball.batter} off ${ball.bowler}!`,
        `MAXIMUM! ${ball.batter} launches ${ball.bowler} over the ropes!`,
        `BOOM! Clean strike from ${ball.batter} — sails into the stands for 6!`,
      ],
      seq
    );
  }
  if (ball.batterRuns === 4) {
    return pickVariant(
      [
        `FOUR! Crisp boundary by ${ball.batter} off ${ball.bowler}.`,
        `FOUR! ${ball.batter} picks it up with a classic drive to the fence.`,
        `SHOT! ${ball.batter} threads the gap for a boundary off ${ball.bowler}.`,
      ],
      seq
    );
  }
  if (ball.totalRuns === 0) {
    return pickVariant(
      [
        `Dot ball. Tight bowling from ${ball.bowler} to ${ball.batter}.`,
        `No run. ${ball.batter} defends solidly off ${ball.bowler}.`,
        `Smart bowling by ${ball.bowler}, keeps ${ball.batter} quiet.`,
        `Play and a miss! Good delivery from ${ball.bowler}.`,
      ],
      seq
    );
  }
  if (ball.totalRuns === 1) {
    return pickVariant(
      [
        `Single. Good running between the wickets by ${ball.batter}.`,
        `Tucked away to mid-wicket for a quick single by ${ball.batter}.`,
        `${ball.batter} rotates the strike with a smart single off ${ball.bowler}.`,
        `Pushed into the gap for one by ${ball.batter}.`,
      ],
      seq
    );
  }
  if (ball.totalRuns === 2) {
    return pickVariant(
      [
        `Two runs! ${ball.batter} places it into the gap.`,
        `Good hustle! ${ball.batter} comes back for a comfortable two.`,
      ],
      seq
    );
  }
  if (ball.totalRuns === 3) {
    return `Three runs! Great hustle between the wickets by ${ball.batter}.`;
  }
  return `${ball.totalRuns} runs scored by ${ball.batter}.`;
}

export default function BallFeed({
  balls = [],
  loading,
  error,
  pageSize = 15,
  matchCycleId,
  scrollable = true,
}) {
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const scopedBalls = matchCycleId
    ? balls.filter((b) => !b.matchCycleId || b.matchCycleId === matchCycleId)
    : balls;
  const ordered = [...scopedBalls].sort((a, b) => b.seq - a.seq);
  const visible = ordered.slice(0, visibleCount);
  const hasMore = ordered.length > visibleCount;

  return (
    <section
      aria-label="Ball-by-ball Commentary"
      className="kb-card rounded-2xl p-4 sm:p-5"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base font-semibold text-white">Ball-by-Ball Commentary</h2>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#00E676]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse" />
            Live
          </span>
        </div>
        <span className="text-xs text-[#A8B3C2]">
          Showing {visible.length} of {ordered.length} deliveries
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
          <ul
            className={`mt-4 ml-2 border-l border-white/10 pl-4 space-y-2.5 [overflow-anchor:none] ${
              scrollable ? 'max-h-[480px] overflow-y-auto pr-1.5' : ''
            }`}
          >
            {visible.map((ball, idx) => {
              const badge = getBadge(ball);
              const isLatest = idx === 0;
              return (
                <li
                  key={ball.seq}
                  className={`relative rounded-xl px-3 py-2.5 flex items-start gap-3 transition ${
                    isLatest
                      ? 'bg-emerald-500/[0.08] border border-emerald-500/25'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    className={`absolute -left-[21px] top-4 w-2.5 h-2.5 rounded-full border-2 border-[#0B141D] ${
                      isLatest ? 'bg-[#00E676]' : 'bg-slate-600'
                    }`}
                  />
                  <span className="text-xs font-semibold text-[#A8B3C2] tabular-nums w-12 shrink-0 pt-1">
                    {ball.over}.{ball.ballInOver} ov
                  </span>
                  <span
                    className={`shrink-0 inline-flex items-center justify-center w-7 h-7 rounded-full border text-[11px] font-bold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      {ball.bowler} to {ball.batter}
                    </div>
                    <p className="mt-0.5 text-xs sm:text-sm text-[#A8B3C2]">
                      {ball.commentary || formatFallbackCommentary(ball)}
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
