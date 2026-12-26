import { Trophy, Crown } from 'lucide-react';
import { getUserAvatar } from '../utils/avatars';
import { useAuth } from '../context/AuthContext';

export default function Leaderboard({ entries = [], loading, error }) {
  const { user } = useAuth();
  return (
    <section
      id="leaderboard-section"
      aria-label="Live Leaderboard"
      className="kb-leaderboard-card rounded-2xl p-4 sm:p-5 scroll-mt-20"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Leaderboard</h2>
            <p className="text-[11px] text-[#A8B3C2]">Top Fans Predicting Live</p>
          </div>
        </div>
        <span className="text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-[#A8B3C2]">
          This Match
        </span>
      </div>

      {loading && (
        <p className="py-6 text-center text-sm text-slate-400">Loading leaderboard...</p>
      )}

      {!loading && error && (
        <p className="py-6 text-center text-sm text-rose-400">{error}</p>
      )}

      {!loading && !error && entries.length === 0 && (
        <p className="py-6 text-center text-sm text-slate-400">
          No predictions scored yet.
        </p>
      )}

      {!loading && !error && entries.length > 0 && (
        <div className="mt-3 overflow-x-auto rounded-xl bg-slate-950/65 px-2.5 py-1.5 border border-white/[0.06] backdrop-blur-[2px]">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-xs text-slate-400 border-b border-slate-800">
                <th className="py-2 pr-2 font-medium">Rank</th>
                <th className="py-2 px-2 font-medium">Fan</th>
                <th className="py-2 px-2 font-medium text-right">Exact</th>
                <th className="py-2 pl-2 font-medium text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {entries.map((entry) => {
                const isMe =
                  (user?.id && entry.userId === user.id) ||
                  (user?.name && entry.name === user.name);
                const rankBadge =
                  entry.rank === 1
                    ? '🥇'
                    : entry.rank === 2
                      ? '🥈'
                      : entry.rank === 3
                        ? '🥉'
                        : `#${entry.rank}`;
                return (
                  <tr
                    key={entry.userId}
                    className={`text-slate-200 transition ${
                      isMe
                        ? 'bg-emerald-500/15'
                        : entry.rank === 1
                          ? 'bg-amber-500/[0.08]'
                          : ''
                    }`}
                  >
                    <td className="py-2 pr-2 font-semibold text-slate-300">
                      {rankBadge}
                    </td>
                    <td className="py-2 px-2 font-medium truncate max-w-[180px]">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-6 h-6 rounded-full bg-white/[0.06] border border-white/10 inline-flex items-center justify-center text-xs shrink-0">
                          {getUserAvatar(entry.name)}
                        </span>
                        {entry.rank === 1 && (
                          <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
                        )}
                        <span className={`truncate ${isMe ? 'text-[#00E676] font-bold' : ''}`}>
                          {entry.name}
                        </span>
                        {isMe && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00E676]/20 text-[#00E676] font-bold shrink-0">
                            You
                          </span>
                        )}
                        {(entry.correctPredictions ?? 0) > 0 && (
                          <span
                            className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/25 shrink-0"
                            title={`${entry.correctPredictions} exact prediction(s)`}
                          >
                            🔥x{entry.correctPredictions}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right text-slate-400">
                      {entry.correctPredictions ?? 0}
                    </td>
                    <td className="py-2 pl-2 text-right font-bold text-emerald-400">
                      {entry.points}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
