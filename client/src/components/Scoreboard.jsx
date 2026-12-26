import { Wifi, WifiOff, RefreshCw, Bell, BellOff } from 'lucide-react';
import LiveStats from './LiveStats';
import TeamFlag from './TeamFlag';
import { calculateWinProbability } from './WinProbabilityBar';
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

export default function Scoreboard({
  match,
  recentBalls = [],
  connectionStatus,
  wicketAlertsEnabled = false,
  onToggleWicketAlerts,
  wicketBanner = '',
  celebrationMatch = null,
}) {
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

  const winnerMatch = celebrationMatch || (match.status === 'completed' ? match : null);
  const wTeamAShort = (winnerMatch?.teamA?.shortName || teamAShort).toUpperCase();
  const wTeamAName = (winnerMatch?.teamA?.name || teamAName).toLowerCase();
  const wTeamBShort = (winnerMatch?.teamB?.shortName || teamBShort).toUpperCase();
  const wTeamBName = (winnerMatch?.teamB?.name || teamBName).toLowerCase();
  const winnerLower = (winnerMatch?.winner || '').toLowerCase();
  const winningShort =
    winnerLower.includes(wTeamBShort.toLowerCase()) || winnerLower.includes(wTeamBName)
      ? wTeamBShort
      : winnerLower.includes(wTeamAShort.toLowerCase()) || winnerLower.includes(wTeamAName)
      ? wTeamAShort
      : null;

  // Compute Player of the Match from the winning team when match is completed
  let playerOfTheMatch = null;
  if (winnerMatch && Array.isArray(winnerMatch.inningsStats)) {
    const impactMap = new Map();
    for (const inn of winnerMatch.inningsStats) {
      const innBatTeam = (inn.battingTeam || '').toUpperCase();
      const innBowlTeam = (inn.bowlingTeam || '').toUpperCase();
      if (!winningShort || innBatTeam === winningShort) {
        for (const b of inn.batting || []) {
          const cur = impactMap.get(b.name) || { name: b.name, runs: 0, wickets: 0, score: 0 };
          cur.runs += b.runs || 0;
          cur.score += b.runs || 0;
          impactMap.set(b.name, cur);
        }
      }
      if (!winningShort || innBowlTeam === winningShort) {
        for (const bw of inn.bowling || []) {
          const cur = impactMap.get(bw.name) || { name: bw.name, runs: 0, wickets: 0, score: 0 };
          cur.wickets += bw.wickets || 0;
          cur.score += (bw.wickets || 0) * 25;
          impactMap.set(bw.name, cur);
        }
      }
    }
    for (const entry of impactMap.values()) {
      if (!playerOfTheMatch || entry.score > playerOfTheMatch.score) {
        playerOfTheMatch = entry;
      }
    }
  }

  const winnerTeamShort = winningShort || wTeamAShort;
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
      className="kb-stadium-card rounded-2xl p-4 sm:p-6 relative overflow-hidden"
    >
      {winnerMatch && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-20 flex justify-around items-start overflow-hidden"
        >
          {['🎆', '✨', '🎇', '🎉', '✨', '🎆'].map((icon, idx) => (
            <span
              key={idx}
              className="text-xl sm:text-2xl animate-bounce"
              style={{ animationDelay: `${idx * 150}ms` }}
            >
              {icon}
            </span>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 border border-emerald-500/30">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {match.status?.toUpperCase() || 'LIVE'}
            </span>
            <span className="text-xs text-slate-400">
              Innings {currentInnings}
              {match.matchNumber ? ` • Match #${match.matchNumber}` : ''}
              {match.venue ? ` • ${match.venue}` : ''}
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

        <div className="flex items-center gap-2">
          {onToggleWicketAlerts && (
            <button
              type="button"
              onClick={onToggleWicketAlerts}
              aria-pressed={wicketAlertsEnabled}
              aria-label={wicketAlertsEnabled ? 'Disable wicket alerts' : 'Enable wicket alerts'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-[#00E676] ${
                wicketAlertsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700'
              }`}
            >
              {wicketAlertsEnabled ? (
                <Bell className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <BellOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span className="hidden sm:inline">
                {wicketAlertsEnabled ? 'Wicket Alerts On' : 'Wicket Alerts'}
              </span>
            </button>
          )}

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
      </div>

      {wicketBanner && (
        <div
          role="status"
          className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 flex items-center gap-2"
        >
          <span>🏏 {wicketBanner}</span>
        </div>
      )}

      {/* Both Teams Cricbuzz-Style Scoreboard (first-batting team always on left, VS in center) */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-4">
        {(() => {
          const order = (currentInnings === 1 ? isTeamBBatting : !isTeamBBatting)
            ? ['B', 'A']
            : ['A', 'B'];
          const renderTeam = (slot, alignRight) => {
            const isA = slot === 'A';
            const name = isA ? teamAName : teamBName;
            const short = isA ? teamAShort : teamBShort;
            const isBatting = isA ? isTeamABatting : isTeamBBatting;

            return (
              <div
                key={slot}
                className={`flex items-center gap-3 sm:gap-4 rounded-xl border p-3.5 ${
                  alignRight ? 'sm:flex-row-reverse sm:text-right' : ''
                } ${
                  isBatting && match.status !== 'completed'
                    ? 'border-[#00E676]/40 bg-[#00E676]/[0.06]'
                    : 'border-white/[0.08] bg-slate-950/45'
                }`}
              >
                <TeamFlag
                  shortName={short}
                  name={name}
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border-2 border-white/20 shrink-0 shadow-md"
                />
                <div className="min-w-0 flex-1">
                  <div className={`flex items-center gap-2 ${alignRight ? 'sm:justify-end' : ''}`}>
                    <span className="text-sm font-bold text-slate-100 truncate">
                      {name} ({short})
                    </span>
                    {isBatting && match.status !== 'completed' && (
                      <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 shrink-0">
                        Batting
                      </span>
                    )}
                  </div>
                  <div className={`mt-1 flex items-baseline gap-2 ${alignRight ? 'sm:justify-end' : ''}`}>
                    {isBatting ? (
                      <>
                        <span className="text-2xl sm:text-3xl font-extrabold text-white">
                          {sb.runs}/{sb.wickets}
                        </span>
                        <span className="text-sm text-slate-300">({sb.overs} ov)</span>
                      </>
                    ) : currentInnings === 2 ? (
                      <>
                        <span className="text-2xl sm:text-3xl font-extrabold text-white">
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
              </div>
            );
          };

          return (
            <>
              {renderTeam(order[0], false)}
              <div className="flex items-center justify-center">
                <img
                  src="/images/vs-badge.png"
                  alt="VS"
                  className="w-11 h-11 sm:w-14 sm:h-14 object-contain drop-shadow-[0_0_12px_rgba(0,230,118,0.45)]"
                />
              </div>
              {renderTeam(order[1], true)}
            </>
          );
        })()}
      </div>

      {/* Match Situation / Target / Winner / Run Rate */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
        <div className="flex flex-wrap items-center gap-3">
          {winnerMatch?.winner ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center gap-2.5 rounded-xl bg-[#00E676]/15 border border-[#00E676]/40 px-3 py-1.5">
                <TeamFlag
                  shortName={winnerTeamShort}
                  name="Winner"
                  className="w-7 h-7 rounded-full object-cover border border-white/25"
                />
                <span className="text-sm sm:text-base font-extrabold text-[#00E676]">
                  {match.status === 'live'
                    ? `Last Match: ${winnerMatch.winner}`
                    : winnerMatch.winner}
                </span>
              </div>
              {playerOfTheMatch && (
                <span className="text-xs font-semibold text-amber-300">
                  ★ Player of the Match: <strong className="text-white">{playerOfTheMatch.name}</strong>
                  {playerOfTheMatch.runs > 0 ? ` (${playerOfTheMatch.runs} runs` : ' ('}
                  {playerOfTheMatch.wickets > 0
                    ? `${playerOfTheMatch.runs > 0 ? ', ' : ''}${playerOfTheMatch.wickets} wkts)`
                    : ')'}
                </span>
              )}
            </div>
          ) : match.target && currentInnings === 2 ? (
            <span className="text-slate-200 font-medium">
              Target: <strong>{match.target}</strong> • {isTeamABatting ? teamAName : teamBName} needs{' '}
              <strong>{runsNeeded}</strong> runs from <strong>{ballsRemaining}</strong> balls
              {reqRunRate ? ` (RRR: ${reqRunRate})` : ''}
            </span>
          ) : (
            <span className="text-slate-400">
              Run Rate: <strong className="text-slate-200">{Number(sb.runRate || 0).toFixed(2)}</strong>
            </span>
          )}
        </div>

        {latestBall && null}
      </div>

      <div className="mt-4">
        <LiveStats match={match} />
      </div>

      {lastSix.length > 0 && (
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto kb-no-scrollbar">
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

      {/* Compact Win Probability Line */}
      {(() => {
        const { teamA, teamB } = calculateWinProbability(match);
        return (
          <div className="mt-3 pt-2.5 border-t border-white/[0.08]">
            <div className="flex items-center justify-between text-[11px] font-semibold mb-1">
              <span className="text-[#00E676]">
                {teamAShort} <span className="text-white">{teamA}%</span>
              </span>
              <span className="uppercase tracking-wider text-[#A8B3C2] text-[10px]">
                Win Probability
              </span>
              <span className="text-amber-300">
                <span className="text-white">{teamB}%</span> {teamBShort}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex">
              <div
                className="h-full bg-gradient-to-r from-[#00C853] to-[#00E676] transition-all duration-500"
                style={{ width: `${teamA}%` }}
              />
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-amber-500 transition-all duration-500"
                style={{ width: `${teamB}%` }}
              />
            </div>
          </div>
        );
      })()}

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

      {Array.isArray(match.inningsSummaries) && match.inningsSummaries.length > 0 && (() => {
        const latestSummary = match.inningsSummaries[match.inningsSummaries.length - 1];
        if (!latestSummary?.highlights?.length) return null;
        return (
          <div className="mt-3 pt-3 border-t border-white/[0.08]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 mb-1.5">
              AI Innings Highlights — {latestSummary.battingTeam} ({latestSummary.scoreText})
            </div>
            <ul className="space-y-1 text-xs text-slate-300 list-disc pl-4">
              {latestSummary.highlights.map((hl, idx) => (
                <li key={idx}>{hl}</li>
              ))}
            </ul>
          </div>
        );
      })()}
    </section>
  );
}
