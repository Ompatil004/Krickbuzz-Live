import { useEffect, useState, useCallback, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  getMatchApi,
  getMatchesApi,
  getMatchBallsApi,
  getLeaderboardApi,
  getMyPredictionsApi,
  getChatMessagesApi,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import Scoreboard from '../components/Scoreboard';
import ScorecardTab from '../components/ScorecardTab';
import SquadsTab from '../components/SquadsTab';
import BallFeed from '../components/BallFeed';
import PredictionPanel from '../components/PredictionPanel';
import Leaderboard from '../components/Leaderboard';
import FanChat from '../components/FanChat';
import AskMatch from '../components/AskMatch';
import ScheduleSection from '../components/ScheduleSection';
import CricketLoader from '../components/CricketLoader';
import {
  enableWicketAlerts,
  getWicketAlertsEnabled,
  notifyWicket,
  setWicketAlertsEnabled as persistWicketAlertsPref,
} from '../utils/notifications';

const MATCH_ID = 'demo';
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_snapshot';

const TABS = [
  { id: 'live', label: 'Live' },
  { id: 'scorecard', label: 'Scorecard' },
  { id: 'commentary', label: 'Commentary' },
  { id: 'squads', label: 'Squads' },
  { id: 'predictions', label: 'Predictions' },
  { id: 'chat', label: 'Fan Chat' },
  { id: 'ask', label: 'Ask AI' },
];

export default function HomePage() {
  const { openAuthModal } = useOutletContext() || {};
  const { isAuthenticated } = useAuth();

  const [activeTab, setActiveTab] = useState('live');
  const [match, setMatch] = useState(null);
  const [schedule, setSchedule] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [wakingUp, setWakingUp] = useState(false);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [wicketAlertsEnabled, setWicketAlertsEnabledState] = useState(() =>
    getWicketAlertsEnabled()
  );
  const [wicketBanner, setWicketBanner] = useState('');
  const [celebrationMatch, setCelebrationMatch] = useState(null);
  const tabRefs = useRef({});
  const initialSeqRef = useRef(0);
  const wicketTimerRef = useRef(null);
  const celebrationTimerRef = useRef(null);
  const wicketAlertsRef = useRef(wicketAlertsEnabled);
  wicketAlertsRef.current = wicketAlertsEnabled;

  useEffect(() => {
    return () => {
      if (wicketTimerRef.current) clearTimeout(wicketTimerRef.current);
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(new CustomEvent('kb:tab-changed', { detail: activeTab }));
  }, [activeTab]);

  useEffect(() => {
    const onOffline = () => setIsOnline(false);
    const onOnline = () => {
      setIsOnline(true);
      if (offlineFallback) {
        setReloadKey((k) => k + 1);
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [offlineFallback]);

  useEffect(() => {
    const onSelectTab = (e) => {
      if (e.detail === 'schedule') {
        document.getElementById('wc-schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      if (e.detail === 'leaderboard') {
        setActiveTab('predictions');
        setTimeout(() => {
          document.getElementById('leaderboard-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
        return;
      }
      if (e.detail === 'chat') {
        setActiveTab('chat');
        setTimeout(() => {
          document.getElementById('fan-chat-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
        return;
      }
      if (e.detail && TABS.some((t) => t.id === e.detail)) {
        setActiveTab(e.detail);
        tabRefs.current[e.detail]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    };
    window.addEventListener('kb:select-tab', onSelectTab);
    return () => window.removeEventListener('kb:select-tab', onSelectTab);
  }, []);

  useEffect(() => {
    let active = true;
    let retryTimer = null;
    setLoading(true);
    setWakingUp(false);
    setError('');

    async function loadInitial(attempt = 0) {
      try {
        const [matchRes, matchesRes, ballsRes, lbRes, chatRes] = await Promise.all([
          getMatchApi(MATCH_ID),
          typeof getMatchesApi === 'function' ? getMatchesApi().catch(() => null) : Promise.resolve(null),
          getMatchBallsApi(MATCH_ID, 0),
          getLeaderboardApi(MATCH_ID),
          getChatMessagesApi(MATCH_ID, 50),
        ]);
        if (!active) return;
        setMatch(matchRes.match);
        if (matchesRes?.schedule) setSchedule(matchesRes.schedule);
        setBalls(ballsRes.balls || []);
        setLeaderboard(lbRes.leaderboard || []);
        setChatMessages(chatRes.messages || []);
        initialSeqRef.current =
          (ballsRes.balls || []).length > 0
            ? ballsRes.balls[ballsRes.balls.length - 1].seq
            : matchRes.match?.lastSeq || 0;
        setOfflineFallback(false);
        setLoading(false);
        setWakingUp(false);
      } catch (err) {
        if (!active) return;
        const isBrowserOffline =
          typeof navigator !== 'undefined' && navigator.onLine === false;
        if (!isBrowserOffline && attempt < 2 && (!err.response || err.response.status >= 500)) {
          setWakingUp(true);
          retryTimer = setTimeout(() => loadInitial(attempt + 1), 3000);
          return;
        }
        try {
          const cachedRaw = localStorage.getItem(OFFLINE_CACHE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw);
            if (cached?.match) {
              setMatch(cached.match);
              setBalls(cached.balls || []);
              setLeaderboard(cached.leaderboard || []);
              setOfflineFallback(true);
              setLoading(false);
              setWakingUp(false);
              return;
            }
          }
        } catch {
          // Ignore corrupted cache
        }
        setError(err.response?.data?.error?.message || 'Failed to load match data.');
        setLoading(false);
        setWakingUp(false);
      }
    }

    loadInitial();

    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [reloadKey]);

  useEffect(() => {
    if (!isAuthenticated) {
      setMyPredictions([]);
      return;
    }
    let active = true;
    getMyPredictionsApi(MATCH_ID)
      .then((res) => {
        if (active) setMyPredictions(res.predictions || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!match || offlineFallback) return;
    try {
      localStorage.setItem(
        OFFLINE_CACHE_KEY,
        JSON.stringify({
          match,
          balls: balls.slice(-120),
          leaderboard: leaderboard.slice(0, 20),
          savedAt: Date.now(),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [match, balls, leaderboard, offlineFallback]);

  const handleToggleWicketAlerts = useCallback(async () => {
    if (wicketAlertsRef.current) {
      persistWicketAlertsPref(false);
      setWicketAlertsEnabledState(false);
      setWicketBanner('');
      return;
    }
    const result = await enableWicketAlerts();
    setWicketAlertsEnabledState(true);
    if (result?.permission === 'denied') {
      setWicketBanner('Browser notifications are blocked — live wicket alerts will appear here in-app.');
    } else {
      setWicketBanner('Wicket alerts enabled for live dismissals.');
    }
    if (wicketTimerRef.current) clearTimeout(wicketTimerRef.current);
    wicketTimerRef.current = setTimeout(() => setWicketBanner(''), 4500);
  }, []);

  const handleBall = useCallback((msg) => {
    if (msg.matchId && msg.matchId !== MATCH_ID) return;
    const incoming = {
      matchId: msg.matchId,
      seq: msg.seq,
      ...msg.data,
    };

    if (msg.match?.status === 'completed') {
      setCelebrationMatch(msg.match);
      if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
      celebrationTimerRef.current = setTimeout(() => setCelebrationMatch(null), 8000);
    } else if (
      msg.match &&
      msg.match.status === 'live' &&
      (msg.match.scoreboard?.legalBalls || 0) >= 3
    ) {
      setCelebrationMatch(null);
    }

    setBalls((prev) => {
      if (prev.some((b) => b.seq === incoming.seq)) return prev;
      return [...prev, incoming];
    });

    let updatedScoreboard = msg.match?.scoreboard || null;
    setMatch((prev) => {
      if (!prev) return prev;
      if (msg.match) {
        if (msg.match.lastSeq && prev.lastSeq && msg.match.lastSeq < prev.lastSeq) {
          return prev;
        }
        return {
          ...prev,
          ...msg.match,
        };
      }
      if (prev.lastSeq && incoming.seq <= prev.lastSeq) {
        return prev;
      }
      const sb = prev.scoreboard || { runs: 0, wickets: 0, legalBalls: 0 };
      const runs = sb.runs + incoming.totalRuns;
      const wickets = sb.wickets + (incoming.wicket ? 1 : 0);
      const legalBalls = sb.legalBalls + (incoming.legalDelivery ? 1 : 0);
      const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
      const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;
      updatedScoreboard = { runs, wickets, legalBalls, overs, runRate };

      return {
        ...prev,
        scoreboard: updatedScoreboard,
      };
    });

    if (incoming.wicket && incoming.seq > initialSeqRef.current) {
      initialSeqRef.current = incoming.seq;
      if (wicketAlertsRef.current) {
        notifyWicket(incoming, updatedScoreboard || {});
      }
      setWicketBanner(
        `WICKET! ${incoming.batter || 'Batter'} (${incoming.wicketType || 'out'}) b ${
          incoming.bowler || 'Bowler'
        }`
      );
      if (wicketTimerRef.current) clearTimeout(wicketTimerRef.current);
      wicketTimerRef.current = setTimeout(() => setWicketBanner(''), 6000);
    } else if (incoming.seq > initialSeqRef.current) {
      initialSeqRef.current = incoming.seq;
    }
  }, []);

  const handleCommentary = useCallback((msg) => {
    if (msg.matchId && msg.matchId !== MATCH_ID) return;
    setBalls((prev) =>
      prev.map((b) =>
        b.seq === msg.seq
          ? { ...b, commentary: msg.commentary, commentaryStatus: 'generated' }
          : b
      )
    );
  }, []);

  const handleInningsSummary = useCallback((summary) => {
    if (!summary) return;
    setMatch((prev) => {
      if (!prev) return prev;
      const existing = Array.isArray(prev.inningsSummaries) ? prev.inningsSummaries : [];
      if (existing.some((s) => s.inningsNumber === summary.inningsNumber)) return prev;
      return {
        ...prev,
        inningsSummaries: [...existing, summary],
      };
    });
  }, []);

  const handleScheduleUpdate = useCallback((payload) => {
    if (!payload) return;
    if (payload.schedule) setSchedule(payload.schedule);
    if (payload.match) setMatch(payload.match);
  }, []);

  const handleLeaderboard = useCallback((nextLeaderboard) => {
    setLeaderboard(nextLeaderboard);
  }, []);

  const handleChatMessage = useCallback((incomingMsg) => {
    if (!incomingMsg) return;
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === incomingMsg.id)) return prev;
      return [...prev, incomingMsg];
    });
  }, []);

  const initialSince = balls.length > 0 ? balls[balls.length - 1].seq : (match?.lastSeq || 0);

  const { connectionStatus } = useMatchSocket(MATCH_ID, {
    initialSince,
    enabled: !loading && !error && !offlineFallback && Boolean(match),
    onBall: handleBall,
    onCommentary: handleCommentary,
    onLeaderboard: handleLeaderboard,
    onChatMessage: handleChatMessage,
    onInningsSummary: handleInningsSummary,
    onScheduleUpdate: handleScheduleUpdate,
  });

  const effectiveConnectionStatus =
    offlineFallback || !isOnline ? 'disconnected' : connectionStatus;

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('kb:connection-status', { detail: effectiveConnectionStatus })
    );
  }, [effectiveConnectionStatus]);

  if (loading) {
    return (
      <CricketLoader
        message={
          wakingUp
            ? 'Waking up live match server... please wait.'
            : 'Loading live match centre...'
        }
      />
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center space-y-3">
        <p className="text-sm text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => setReloadKey((k) => k + 1)}
          className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {offlineFallback && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-200 flex items-center justify-between gap-2"
        >
          <span>Offline Mode — Showing last saved scorecard. Live updates resume when online.</span>
          <button
            type="button"
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-100 font-semibold transition"
          >
            Reconnect
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        <div className="lg:col-span-2">
          <Scoreboard
            match={match}
            recentBalls={balls}
            connectionStatus={effectiveConnectionStatus}
            wicketAlertsEnabled={wicketAlertsEnabled}
            onToggleWicketAlerts={handleToggleWicketAlerts}
            wicketBanner={wicketBanner}
            celebrationMatch={celebrationMatch}
          />
        </div>
        <div className={activeTab === 'chat' ? 'hidden' : 'lg:col-span-1'}>
          <FanChat
            matchId={MATCH_ID}
            messages={chatMessages}
            loading={false}
            error=""
            onMessageSent={handleChatMessage}
            onOpenAuth={openAuthModal}
            isVisible={activeTab !== 'chat'}
            connectionStatus={effectiveConnectionStatus}
          />
        </div>
      </div>

      {/* Sticky Navigation Tabs */}
      <nav
        aria-label="Match Sections"
        role="tablist"
        className="kb-no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-800 sticky top-14 z-10 bg-slate-950/95 backdrop-blur pt-1"
      >
        {TABS.map((tab, index) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              ref={(el) => {
                if (el) tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => {
                let nextIndex = null;
                if (e.key === 'ArrowRight') {
                  nextIndex = (index + 1) % TABS.length;
                } else if (e.key === 'ArrowLeft') {
                  nextIndex = (index - 1 + TABS.length) % TABS.length;
                } else if (e.key === 'Home') {
                  nextIndex = 0;
                } else if (e.key === 'End') {
                  nextIndex = TABS.length - 1;
                }
                if (nextIndex !== null) {
                  e.preventDefault();
                  const nextTab = TABS[nextIndex];
                  setActiveTab(nextTab.id);
                  tabRefs.current[nextTab.id]?.focus();
                }
              }}
              className={`shrink-0 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#00E676] ${
                isSelected
                  ? 'bg-[#00E676] text-[#05120B] shadow-[0_0_16px_rgba(0,230,118,0.28)]'
                  : 'bg-[#0B141D] text-[#A8B3C2] border border-white/[0.08] hover:text-white hover:border-white/20'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div
        role="tabpanel"
        id={`tabpanel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        tabIndex={0}
        className="focus:outline-none"
      >

      {activeTab === 'live' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
          <div className="lg:col-span-2 space-y-4 sm:space-y-6">
            <BallFeed balls={balls} loading={false} error="" pageSize={10} matchCycleId={match?.matchCycleId} />
            <AskMatch matchId={MATCH_ID} />
          </div>
          <div className="space-y-4 sm:space-y-6">
            <PredictionPanel
              matchId={MATCH_ID}
              match={match}
              balls={balls}
              myPredictions={myPredictions}
              onPredictionSubmitted={(pred) =>
                setMyPredictions((prev) => [...prev, pred])
              }
              onOpenAuth={openAuthModal}
            />
            <Leaderboard entries={leaderboard} loading={false} error="" />
          </div>
        </div>
      )}

      {activeTab === 'scorecard' && <ScorecardTab match={match} />}
      {activeTab === 'commentary' && (
        <BallFeed
          balls={balls}
          loading={false}
          error=""
          pageSize={20}
          matchCycleId={match?.matchCycleId}
          scrollable={false}
        />
      )}
      {activeTab === 'squads' && <SquadsTab match={match} />}
      {activeTab === 'predictions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <PredictionPanel
            matchId={MATCH_ID}
            match={match}
            balls={balls}
            myPredictions={myPredictions}
            onPredictionSubmitted={(pred) =>
              setMyPredictions((prev) => [...prev, pred])
            }
            onOpenAuth={openAuthModal}
          />
          <Leaderboard entries={leaderboard} loading={false} error="" />
        </div>
      )}
      {activeTab === 'chat' && (
        <FanChat
          sectionId="fan-chat-section"
          matchId={MATCH_ID}
          messages={chatMessages}
          loading={false}
          error=""
          onMessageSent={handleChatMessage}
          onOpenAuth={openAuthModal}
          isVisible={activeTab === 'chat'}
          connectionStatus={effectiveConnectionStatus}
        />
      )}
      {activeTab === 'ask' && <AskMatch matchId={MATCH_ID} />}
      </div>

      <ScheduleSection schedule={schedule} match={match} />
    </div>
  );
}
