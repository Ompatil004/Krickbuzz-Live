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

function pickVariant(variants, ball) {
  const seed = Math.abs(
    (ball?.seq || 0) * 7 + (ball?.over || 0) * 3 + (ball?.ballInOver || 0)
  );
  return variants[seed % variants.length];
}

function formatFallbackCommentary(ball) {
  if (ball.wicket) {
    if (ball.wicketType === 'bowled') {
      return pickVariant(
        [
          `TIMBER! ${ball.bowler} rattles the stumps and ${ball.batter} has to walk back.`,
          `Clean bowled! Right through the gate by ${ball.bowler} — ${ball.batter} departs.`,
          `BOWLED HIM! ${ball.batter} misses a sharp nip-backer from ${ball.bowler} and hears the death rattle.`,
          `Castled! ${ball.bowler} hits the top of off stump to send ${ball.batter} packing.`,
        ],
        ball
      );
    }
    if (ball.wicketType === 'caught') {
      return pickVariant(
        [
          `CAUGHT! ${ball.batter} skies one off ${ball.bowler} and the fielder makes no mistake.`,
          `Edged and taken! ${ball.bowler} draws the outside edge and ${ball.batter} is gone.`,
          `OUT! ${ball.batter} tries to clear the infield off ${ball.bowler} but holes out cleanly.`,
          `Sharp catch! ${ball.bowler} outfoxes ${ball.batter} with a change of pace.`,
        ],
        ball
      );
    }
    if (ball.wicketType === 'lbw') {
      return pickVariant(
        [
          `LBW! ${ball.bowler} traps ${ball.batter} plumb in front — up goes the finger!`,
          `OUT! Big shout from ${ball.bowler} and ${ball.batter} is pinned right on the back pad.`,
          `Dead in front! ${ball.batter} plays across the line to ${ball.bowler} and walks back LBW.`,
        ],
        ball
      );
    }
    if (ball.wicketType === 'runout') {
      return pickVariant(
        [
          `RUN OUT! Direct hit from the deep and ${ball.batter} is caught well short of the crease.`,
          `Huge mix-up in the middle! Brilliant throw catches ${ball.batter} short — run out.`,
          `OUT! ${ball.batter} sets off for a risky single and pays the price with a sharp run out.`,
        ],
        ball
      );
    }
    if (ball.wicketType === 'stumped') {
      return pickVariant(
        [
          `STUMPED! ${ball.batter} charges down the track to ${ball.bowler} and gets beaten in flight.`,
          `Lightning-quick glovework behind the stumps! ${ball.batter} dragged the back foot out off ${ball.bowler}.`,
        ],
        ball
      );
    }
    const dismissalText =
      ball.wicketType === 'runout' ? 'run out' : ball.wicketType || 'out';
    return pickVariant(
      [
        `WICKET! ${ball.batter} departs (${dismissalText}) off ${ball.bowler}.`,
        `OUT! ${ball.bowler} strikes — ${ball.batter} has to walk back (${dismissalText}).`,
        `Big breakthrough! ${ball.bowler} removes ${ball.batter} (${dismissalText}).`,
      ],
      ball
    );
  }
  if (ball.extraType === 'wide') {
    return pickVariant(
      [
        `Wide ball from ${ball.bowler}, drifting down the leg side.`,
        `${ball.bowler} fires it well outside the off-stump tramline — called wide.`,
        `Straying in line from ${ball.bowler}; the umpire stretches both arms for a wide.`,
        `Too full and too wide outside off by ${ball.bowler}, extra run added.`,
      ],
      ball
    );
  }
  if (ball.extraType === 'noball') {
    return pickVariant(
      [
        `No-ball! ${ball.bowler} oversteps the popping crease, ${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'} added.`,
        `Siren sounds! ${ball.bowler} bowls a front-foot no-ball (${ball.totalRuns} run${ball.totalRuns === 1 ? '' : 's'}).`,
        `Overstepped by ${ball.bowler} — free hit coming up next!`,
      ],
      ball
    );
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    const label = ball.extraType === 'legbye' ? 'leg bye' : 'bye';
    return pickVariant(
      [
        `Missed by ${ball.batter}, and they sneak ${ball.totalRuns} quick ${label}${ball.totalRuns === 1 ? '' : 's'}.`,
        `Smart awareness from ${ball.batter} to pinch ${ball.totalRuns} ${label}${ball.totalRuns === 1 ? '' : 's'} off ${ball.bowler}.`,
      ],
      ball
    );
  }
  if (ball.batterRuns === 6) {
    return pickVariant(
      [
        `SIX! Massive hit by ${ball.batter} — sails effortlessly over long-on off ${ball.bowler}!`,
        `MAXIMUM! ${ball.batter} picks the length early and launches ${ball.bowler} into the second tier!`,
        `BOOM! Clean swing of the bat from ${ball.batter}, dispatched high over deep mid-wicket for 6!`,
        `INTO THE CROWD! ${ball.batter} steps out and smokes ${ball.bowler} straight back down the ground!`,
        `MONSTROUS! ${ball.batter} deposits a short ball from ${ball.bowler} deep beyond the square-leg fence!`,
        `What a strike! ${ball.batter} holds the pose as ${ball.bowler} watches it sail over extra cover for six!`,
        `HIGH AND HANDSOME! ${ball.batter} clears the front leg and sends ${ball.bowler} flying over cow corner!`,
        `Effortless power from ${ball.batter} — whipped off the hips off ${ball.bowler} for a huge maximum!`,
      ],
      ball
    );
  }
  if (ball.batterRuns === 4) {
    return pickVariant(
      [
        `FOUR! Crisp cover drive by ${ball.batter} off ${ball.bowler}, racing across the outfield.`,
        `FOUR! ${ball.batter} threads the gap past backward point with clinical timing.`,
        `SHOT! ${ball.batter} leans into it and drills ${ball.bowler} straight past mid-off for four!`,
        `Classy wrists! ${ball.batter} flicks ${ball.bowler} effortlessly through mid-wicket to the fence.`,
        `FOUR! Short and wide from ${ball.bowler}, and ${ball.batter} slashes it hard behind point.`,
        `Pulled away in control! ${ball.batter} finds the deep square-leg boundary off ${ball.bowler}.`,
        `Edged... and safe! ${ball.batter} gets a thick outside edge off ${ball.bowler} past slip for four.`,
        `Lofted cleanly over the infield! ${ball.batter} beats the chasing fielder to collect four off ${ball.bowler}.`,
        `Text-book straight drive! ${ball.batter} shows the full face of the bat to ${ball.bowler} for a boundary.`,
      ],
      ball
    );
  }
  if (ball.totalRuns === 0) {
    return pickVariant(
      [
        `Dot ball. Tight line from ${ball.bowler}, ${ball.batter} defends solidly off the front foot.`,
        `Beaten! ${ball.bowler} angles one across the outside edge and ${ball.batter} plays and misses.`,
        `No run. ${ball.batter} punches it crisply off ${ball.bowler}, straight to extra cover.`,
        `Sharp bowling from ${ball.bowler} on a hard length — ${ball.batter} can only block it back down the pitch.`,
        `Slower delivery deceives ${ball.batter}, tapped gently back to ${ball.bowler} for no run.`,
        `Good carry to the keeper! ${ball.batter} shoulders arms and leaves ${ball.bowler} outside off.`,
        `Cramped for room by ${ball.bowler}, ${ball.batter} tucks it straight to short mid-wicket.`,
        `Solid defense right under the eyes by ${ball.batter} — ${ball.bowler} builds dot-ball pressure.`,
        `Firm push toward mid-off from ${ball.batter}, well fielded inside the circle to save the single.`,
        `Beats the inside edge! ${ball.bowler} gets subtle movement back in and keeps ${ball.batter} quiet.`,
      ],
      ball
    );
  }
  if (ball.totalRuns === 1) {
    return pickVariant(
      [
        `Tapped into the cover gap with soft hands by ${ball.batter} for a brisk single.`,
        `Tucked neatly off the pads to deep square leg — ${ball.batter} rotates the strike.`,
        `${ball.batter} drops it at his feet and calls early to pinch a sharp single off ${ball.bowler}.`,
        `Punched firmly down to long-on by ${ball.batter} for an easy single.`,
        `Guided with an open bat face down to third man by ${ball.batter} for one.`,
        `Quick single! ${ball.batter} pushes ${ball.bowler} toward mid-off and sprints through before the throw.`,
        `Glanced fine past leg slip by ${ball.batter}, swept up in the deep for a single.`,
        `${ball.batter} works ${ball.bowler} through mid-wicket with calm wrists to keep the scoreboard ticking.`,
        `Driven smoothly to sweeper cover by ${ball.batter} — just a single.`,
        `Short-arm jab into the leg side by ${ball.batter}, cleanly fielded at deep mid-wicket for one.`,
      ],
      ball
    );
  }
  if (ball.totalRuns === 2) {
    return pickVariant(
      [
        `Two runs! ${ball.batter} threads it into the deep cover pocket and pushes hard for the second.`,
        `Good hustle between the wickets! ${ball.batter} flicks ${ball.bowler} into deep square leg for a comfortable two.`,
        `Placed neatly behind square by ${ball.batter} — sharp running turns one into two.`,
        `${ball.batter} punches ${ball.bowler} past mid-off; long chase in the outfield brings back two runs.`,
        `Whipped firmly through mid-wicket by ${ball.batter}, well cut off near the rope to keep it to two.`,
        `Clever placement into the vacant leg-side pocket by ${ball.batter} for a quick brace.`,
      ],
      ball
    );
  }
  if (ball.totalRuns === 3) {
    return pickVariant(
      [
        `Three runs! Superb timing by ${ball.batter}, chased down right on the boundary cushion.`,
        `Great athleticism! ${ball.batter} drives ${ball.bowler} through extra cover and sprints back for three.`,
        `Stopped inches inside the rope! ${ball.batter} collects three well-run runs off ${ball.bowler}.`,
        `Lovely placement into the deep outfield by ${ball.batter} — effortless running yields three.`,
      ],
      ball
    );
  }
  return `${ball.totalRuns} runs scored by ${ball.batter} off ${ball.bowler}.`;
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
