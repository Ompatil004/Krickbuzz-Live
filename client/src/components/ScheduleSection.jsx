import { useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin, Radio, Star } from 'lucide-react';
import TeamFlag from './TeamFlag';

const FILTERS = [
  { id: 'all', label: 'All Matches' },
  { id: 'upcoming', label: 'Future Matches' },
  { id: 'past', label: 'Past Matches' },
];

export default function ScheduleSection({ schedule, match }) {
  const [filter, setFilter] = useState('all');

  const liveMatch = match || schedule?.live;
  const upcoming = schedule?.upcoming || [];
  const past = (schedule?.past || []).slice(0, 5);

  if (!liveMatch && upcoming.length === 0 && past.length === 0) {
    return null;
  }

  return (
    <section
      id="wc-schedule"
      aria-label="India Match Schedule"
      className="kb-card rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#00E676]" />
          <div>
            <h2 className="text-base font-bold text-white">
              India Match Schedule
            </h2>
            <p className="text-[11px] text-[#A8B3C2]">
              Live fixture, upcoming opponents &amp; past match results
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3 py-1 rounded-full text-xs font-semibold transition ${
                filter === f.id
                  ? 'bg-[#00E676] text-[#05120B]'
                  : 'bg-[#0B141D] text-[#A8B3C2] border border-white/[0.08] hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Current Live Fixture */}
      {filter === 'all' && liveMatch && (
        <div className="rounded-xl border border-[#00E676]/40 bg-[#00E676]/[0.07] p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex items-center -space-x-2 shrink-0">
              <TeamFlag
                shortName={liveMatch.teamA?.shortName || 'IND'}
                name={liveMatch.teamA?.name || 'India'}
                className="w-9 h-9 rounded-full object-cover border-2 border-[#0B141D]"
              />
              <TeamFlag
                shortName={liveMatch.teamB?.shortName || 'AUS'}
                name={liveMatch.teamB?.name || 'Australia'}
                className="w-9 h-9 rounded-full object-cover border-2 border-[#0B141D]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-[#00E676]">
                  <Radio className="w-3 h-3 animate-pulse" />
                  Live Now • Match #{liveMatch.matchNumber || 1}
                </span>
              </div>
              <div className="text-sm font-bold text-white truncate mt-0.5">
                {liveMatch.teamA?.name || 'India'} vs {liveMatch.teamB?.name || 'Australia'}
              </div>
              {liveMatch.venue && (
                <div className="text-[11px] text-[#A8B3C2] flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{liveMatch.venue}</span>
                </div>
              )}
            </div>
          </div>

          <div className="text-right">
            <div className="text-base font-extrabold text-white">
              {liveMatch.battingTeam || liveMatch.teamA?.shortName || 'IND'}{' '}
              {liveMatch.scoreboard?.runs ?? 0}/{liveMatch.scoreboard?.wickets ?? 0}
            </div>
            <div className="text-xs text-[#A8B3C2]">
              {liveMatch.scoreboard?.overs || '0.0'} overs
            </div>
          </div>
        </div>
      )}

      {/* Future / Upcoming Matches */}
      {(filter === 'all' || filter === 'upcoming') && upcoming.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <Clock className="w-3.5 h-3.5" />
            <span>Upcoming Fixtures ({upcoming.length})</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {upcoming.map((fx, idx) => (
              <div
                key={`${fx.matchNumber}-${fx.teamB?.shortName}`}
                className="rounded-xl border border-white/[0.08] bg-[#0B141D]/90 p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#A8B3C2] font-semibold">
                    Match #{fx.matchNumber}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-semibold ${
                      idx === 0
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                        : 'bg-white/[0.06] text-[#A8B3C2]'
                    }`}
                  >
                    {idx === 0 ? 'Next Up' : 'Scheduled'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <TeamFlag
                    shortName={fx.teamA?.shortName || 'IND'}
                    name={fx.teamA?.name || 'India'}
                    className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                  />
                  <span className="text-xs font-bold text-white">IND</span>
                  <span className="text-[11px] text-[#A8B3C2]">vs</span>
                  <TeamFlag
                    shortName={fx.teamB?.shortName}
                    name={fx.teamB?.name}
                    className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                  />
                  <span className="text-xs font-bold text-white truncate">
                    {fx.teamB?.name}
                  </span>
                </div>
                <div className="text-[11px] text-[#A8B3C2] flex items-center gap-1 truncate">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{fx.venue}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Past / Completed Matches */}
      {(filter === 'all' || filter === 'past') && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Past Matches ({past.length})</span>
          </div>
          {past.length === 0 ? (
            <p className="text-xs text-[#A8B3C2] py-2">
              Completed matches will appear here once the current match finishes.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {past.map((pm) => (
                <div
                  key={`${pm.matchCycleId}-${pm.matchNumber}`}
                  className="rounded-xl border border-white/[0.08] bg-[#0B141D]/90 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-[#A8B3C2] font-semibold">
                      Match #{pm.matchNumber || 1} • Completed
                    </span>
                    <span className="text-emerald-300 font-bold truncate">
                      {pm.winner}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    {(() => {
                      const firstShort =
                        pm.firstInningsScore?.battingTeam || pm.teamA?.shortName || 'IND';
                      const firstName =
                        firstShort === pm.teamB?.shortName
                          ? pm.teamB?.name || firstShort
                          : pm.teamA?.name || firstShort;
                      const secondShort =
                        pm.secondInningsScore?.battingTeam || pm.teamB?.shortName || 'AUS';
                      const secondName =
                        secondShort === pm.teamA?.shortName
                          ? pm.teamA?.name || secondShort
                          : pm.teamB?.name || secondShort;
                      return (
                        <>
                          <div className="flex items-center gap-2 min-w-0">
                            <TeamFlag
                              shortName={firstShort}
                              name={firstName}
                              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                            />
                            <span className="text-xs font-bold text-white">
                              {firstShort}
                            </span>
                            <span className="text-xs font-semibold text-slate-200">
                              {pm.firstInningsScore?.runs ?? 0}/{pm.firstInningsScore?.wickets ?? 0} ({pm.firstInningsScore?.overs || '20.0'})
                            </span>
                          </div>

                          <div className="flex items-center gap-2 min-w-0">
                            <TeamFlag
                              shortName={secondShort}
                              name={secondName}
                              className="w-7 h-7 rounded-full object-cover border border-white/20 shrink-0"
                            />
                            <span className="text-xs font-bold text-white">
                              {secondShort}
                            </span>
                            <span className="text-xs font-semibold text-slate-200">
                              {pm.secondInningsScore?.runs ?? 0}/{pm.secondInningsScore?.wickets ?? 0} ({pm.secondInningsScore?.overs || '20.0'})
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#A8B3C2] pt-1 border-t border-white/[0.06]">
                    <span className="truncate">{pm.venue}</span>
                    {pm.playerOfTheMatch?.name && (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                        <Star className="w-3 h-3" />
                        POTM: {pm.playerOfTheMatch.name}
                        {pm.playerOfTheMatch.summary ? ` (${pm.playerOfTheMatch.summary})` : ''}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
