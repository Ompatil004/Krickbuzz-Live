import { Wifi, WifiOff, RefreshCw } from 'lucide-react';

function getBallPillStyle(ball) {
  if (ball.wicket) return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  if (ball.batterRuns === 6) return 'bg-emerald-500/25 text-emerald-300 border-emerald-500/50';
  if (ball.batterRuns === 4) return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  if (ball.extraType) return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (ball.totalRuns === 0) return 'bg-slate-800 text-slate-400 border-slate-700';
  return 'bg-slate-800/80 text-slate-100 border-slate-700';
}

function getBallPillLabel(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return `${ball.totalRuns}wd`;
  if (ball.extraType === 'noball') return `${ball.totalRuns}nb`;
  if (ball.extraType === 'bye') return `${ball.totalRuns}b`;
  if (ball.extraType === 'legbye') return `${ball.totalRuns}lb`;
  return String(ball.totalRuns);
}

export default function Scoreboard({ match, recentBalls = [], connectionStatus }) {
  if (!match) return null;

  const sb = match.scoreboard || {
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
  };

  const latestBall = recentBalls[recentBalls.length - 1];
  const lastSix = recentBalls.slice(-6);

  return (
    <section
      aria-label="Live Scoreboard"
      className="rounded-xl border border-slate-800 bg-slate-900/90 p-4 sm:p-6 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 border border-emerald-500/30">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {match.status?.toUpperCase() || 'LIVE'}
            </span>
            <span className="text-xs text-slate-400">
              Innings {match.currentInnings || 1}
            </span>
          </div>
          <h1 className="mt-1.5 text-base sm:text-lg font-semibold text-slate-100">
            {match.title}
          </h1>
        </div>

        <div
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-950/70 px-2.5 py-1 text-xs"
          aria-live="polite"
        >
          {connectionStatus === 'live' && (
            <>
              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-300 font-medium">Live</span>
            </>
          )}
          {connectionStatus === 'reconnecting' && (
            <>
              <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />
              <span className="text-amber-300 font-medium">Reconnecting</span>
            </>
          )}
          {connectionStatus === 'disconnected' && (
            <>
              <WifiOff className="w-3.5 h-3.5 text-rose-400" />
              <span className="text-rose-300 font-medium">Disconnected</span>
            </>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-slate-400">
            {match.battingTeam || match.teamA?.shortName} vs{' '}
            {match.bowlingTeam || match.teamB?.shortName}
          </div>
          <div className="mt-1 flex items-baseline gap-3">
            <span className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {sb.runs}/{sb.wickets}
            </span>
            <span className="text-base sm:text-lg font-medium text-slate-300">
              ({sb.overs} ov)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-1.5">
            <span className="text-slate-400 text-xs block">Run Rate</span>
            <span className="font-semibold text-slate-100">{Number(sb.runRate || 0).toFixed(2)}</span>
          </div>
          {latestBall && (
            <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-3 py-1.5">
              <span className="text-slate-400 text-xs block">Batter / Bowler</span>
              <span className="font-medium text-slate-200">
                {latestBall.batter} • {latestBall.bowler}
              </span>
            </div>
          )}
        </div>
      </div>

      {lastSix.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-400 shrink-0">Recent:</span>
          <div className="flex items-center gap-1.5">
            {lastSix.map((ball) => (
              <span
                key={ball.seq}
                className={`inline-flex items-center justify-center min-w-[2rem] h-7 px-2 rounded-md border text-xs font-semibold ${getBallPillStyle(
                  ball
                )}`}
                title={`Over ${ball.over}.${ball.ballInOver}`}
              >
                {getBallPillLabel(ball)}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
