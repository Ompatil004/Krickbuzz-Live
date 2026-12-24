import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import LiveStats from './LiveStats';
import WinProbabilityBar from './WinProbabilityBar';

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

  const currentInnings = match.currentInnings || 1;
  const teamAName = match.teamA?.name || 'India';
  const teamAShort = match.teamA?.shortName || 'IND';
  const teamBName = match.teamB?.name || 'Australia';
  const teamBShort = match.teamB?.shortName || 'AUS';

  const battingUpper = (match.battingTeam || '').toUpperCase();
  const isTeamABatting =
    battingUpper === teamAShort.toUpperCase() ||
    battingUpper === teamAName.toUpperCase() ||
    (!battingUpper && currentInnings === 1);
  const isTeamBBatting =
    battingUpper === teamBShort.toUpperCase() ||
    battingUpper === teamBName.toUpperCase() ||
    (!battingUpper && currentInnings === 2);

  const firstInnings = match.firstInningsScore;
  const maxBalls = (match.maxOvers || 20) * 6;
  const ballsRemaining = Math.max(0, maxBalls - (sb.legalBalls || 0));
  const runsNeeded = match.target ? Math.max(0, match.target - sb.runs) : null;
  const reqRunRate =
    ballsRemaining > 0 && runsNeeded !== null
      ? ((runsNeeded / ballsRemaining) * 6).toFixed(2)
      : null;

  const latestBall = recentBalls[recentBalls.length - 1];
  const currentInningsBalls = recentBalls.filter(
    (b) =>
      (!match.matchCycleId || !b.matchCycleId || b.matchCycleId === match.matchCycleId) &&
      (b.innings ?? currentInnings) === currentInnings
  );
  const activeOverIndex = Math.floor((sb.legalBalls || 0) / 6);
  const ballsInActiveOver = currentInningsBalls.filter((b) => b.over === activeOverIndex);
  const lastSix =
    ballsInActiveOver.length > 0
      ? ballsInActiveOver
      : activeOverIndex > 0
      ? currentInningsBalls.filter((b) => b.over === activeOverIndex - 1)
      : [];

  return (
    <section
      aria-label="Live Scoreboard"
      className="kb-stadium-card rounded-2xl p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 border border-emerald-500/30">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {match.status?.toUpperCase() || 'LIVE'}
            </span>
            <span className="text-xs text-slate-400">
              Innings {currentInnings}
            </span>
          </div>
          <h1 className="mt-1.5 text-base sm:text-lg font-semibold text-slate-100">
            {match.title}
          </h1>
          {match.toss?.completed && (
            <p className="mt-0.5 text-xs text-slate-400">
              Toss: {match.toss.winner} won the toss and elected to {match.toss.decision}.
            </p>
          )}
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

      {/* Both Teams Cricbuzz-Style Scoreboard (first-batting team always on left) */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[
          ...(currentInnings === 1 ? isTeamBBatting : !isTeamBBatting)
            ? ['B', 'A']
            : ['A', 'B'],
        ].map((slot) =>
          slot === 'A' ? (
            <div
              key="teamA"
              className={`rounded-lg border p-3.5 ${
                isTeamABatting && match.status !== 'completed'
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-slate-800 bg-slate-950/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-100">
                  {teamAName} ({teamAShort})
                </span>
                {isTeamABatting && match.status !== 'completed' && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    Batting
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                {isTeamABatting ? (
                  <>
                    <span className="text-2xl sm:text-3xl font-bold text-white">
                      {sb.runs}/{sb.wickets}
                    </span>
                    <span className="text-sm text-slate-300">({sb.overs} ov)</span>
                  </>
                ) : currentInnings === 2 ? (
                  <>
                    <span className="text-2xl sm:text-3xl font-bold text-white">
                      {firstInnings?.runs ?? 0}/{firstInnings?.wickets ?? 0}
                    </span>
                    <span className="text-sm text-slate-400">
                      ({firstInnings?.overs ?? '20.0'} ov)
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-slate-400">Yet to Bat</span>
                )}
              </div>
            </div>
          ) : (
            <div
              key="teamB"
              className={`rounded-lg border p-3.5 ${
                isTeamBBatting && match.status !== 'completed'
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-slate-800 bg-slate-950/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-100">
                  {teamBName} ({teamBShort})
                </span>
                {isTeamBBatting && match.status !== 'completed' && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    Batting
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                {isTeamBBatting ? (
                  <>
                    <span className="text-2xl sm:text-3xl font-bold text-white">
                      {sb.runs}/{sb.wickets}
                    </span>
                    <span className="text-sm text-slate-300">({sb.overs} ov)</span>
                  </>
                ) : currentInnings === 2 ? (
                  <>
                    <span className="text-2xl sm:text-3xl font-bold text-white">
                      {firstInnings?.runs ?? 0}/{firstInnings?.wickets ?? 0}
                    </span>
                    <span className="text-sm text-slate-400">
                      ({firstInnings?.overs ?? '20.0'} ov)
                    </span>
                  </>
                ) : (
                  <span className="text-sm font-medium text-slate-400">Yet to Bat</span>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Match Situation / Target / Winner / Run Rate */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-3">
          {match.winner ? (
            <span className="font-semibold text-emerald-400">{match.winner}</span>
          ) : match.target && currentInnings === 2 ? (
            <span className="text-slate-200 font-medium">
              Target: <strong>{match.target}</strong> • {teamBName} needs{' '}
              <strong>{runsNeeded}</strong> runs from <strong>{ballsRemaining}</strong> balls
              {reqRunRate ? ` (RRR: ${reqRunRate})` : ''}
            </span>
          ) : (
            <span className="text-slate-400">
              Run Rate: <strong className="text-slate-200">{Number(sb.runRate || 0).toFixed(2)}</strong>
            </span>
          )}
        </div>

        {latestBall && (
          <div className="text-xs text-slate-300">
            <span className="text-slate-400">Batter / Bowler:</span>{' '}
            <span className="font-medium">{latestBall.batter} • {latestBall.bowler}</span>
          </div>
        )}
      </div>

      <div className="mt-4">
        <LiveStats match={match} />
      </div>

      {lastSix.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto">
          <span className="text-xs text-slate-400 shrink-0">Recent:</span>
          <div className="flex items-center gap-1.5">
            {lastSix.map((ball) => (
              <span
                key={ball.seq}
                className={`inline-flex items-center justify-center w-8 h-8 rounded-full border text-xs font-bold shrink-0 ${getBallPillStyle(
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

      {/* Overs Progress Bar */}
      <div className="mt-4 pt-3 border-t border-white/[0.08] flex items-center gap-3">
        <span className="text-xs font-semibold text-white shrink-0">
          {sb.overs || '0.0'} / {match.maxOvers || 20} Overs
        </span>
        <div className="flex-1 h-2 rounded-full bg-slate-800/90 overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#00C853] to-[#00E676] shadow-[0_0_12px_rgba(0,230,118,0.45)] transition-all duration-500"
            style={{ width: `${Math.min(100, Math.round(((sb.legalBalls || 0) / maxBalls) * 100))}%` }}
          />
        </div>
        <span className="text-xs font-semibold text-[#00E676] shrink-0">
          CRR: {Number(sb.runRate || 0).toFixed(2)}
        </span>
      </div>
    </section>
  );
}
