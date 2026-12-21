import { useEffect, useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  getMatchApi,
  getMatchBallsApi,
  getLeaderboardApi,
  getMyPredictionsApi,
  getChatMessagesApi,
} from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import Scoreboard from '../components/Scoreboard';
import BallFeed from '../components/BallFeed';
import PredictionPanel from '../components/PredictionPanel';
import Leaderboard from '../components/Leaderboard';
import FanChat from '../components/FanChat';
import AskMatch from '../components/AskMatch';

const MATCH_ID = 'demo';

export default function HomePage() {
  const { openAuthModal } = useOutletContext() || {};
  const { isAuthenticated } = useAuth();

  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [myPredictions, setMyPredictions] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Initial data load
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');

    Promise.all([
      getMatchApi(MATCH_ID),
      getMatchBallsApi(MATCH_ID, 0),
      getLeaderboardApi(MATCH_ID),
      getChatMessagesApi(MATCH_ID, 50),
    ])
      .then(([matchRes, ballsRes, lbRes, chatRes]) => {
        if (!active) return;
        setMatch(matchRes.match);
        setBalls(ballsRes.balls || []);
        setLeaderboard(lbRes.leaderboard || []);
        setChatMessages(chatRes.messages || []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.error?.message || 'Failed to load match data.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Fetch user's predictions when authenticated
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

  const handleBall = useCallback((msg) => {
    const incoming = {
      matchId: msg.matchId,
      seq: msg.seq,
      ...msg.data,
    };

    setBalls((prev) => {
      if (prev.some((b) => b.seq === incoming.seq)) return prev;
      return [...prev, incoming];
    });

    setMatch((prev) => {
      if (!prev) return prev;
      const sb = prev.scoreboard || { runs: 0, wickets: 0, legalBalls: 0 };
      const runs = sb.runs + incoming.totalRuns;
      const wickets = sb.wickets + (incoming.wicket ? 1 : 0);
      const legalBalls = sb.legalBalls + (incoming.legalDelivery ? 1 : 0);
      const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
      const runRate = legalBalls > 0 ? Number((runs / (legalBalls / 6)).toFixed(2)) : 0;

      return {
        ...prev,
        scoreboard: { runs, wickets, legalBalls, overs, runRate },
      };
    });
  }, []);

  const handleCommentary = useCallback((msg) => {
    setBalls((prev) =>
      prev.map((b) =>
        b.seq === msg.seq
          ? { ...b, commentary: msg.commentary, commentaryStatus: 'generated' }
          : b
      )
    );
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

  const initialSince = balls.length > 0 ? balls[balls.length - 1].seq : 0;

  const { connectionStatus } = useMatchSocket(MATCH_ID, {
    initialSince,
    onBall: handleBall,
    onCommentary: handleCommentary,
    onLeaderboard: handleLeaderboard,
    onChatMessage: handleChatMessage,
  });

  if (loading) {
    return (
      <div className="py-16 text-center text-sm text-slate-400">
        Loading live match centre...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm text-rose-300">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <Scoreboard
        match={match}
        recentBalls={balls}
        connectionStatus={connectionStatus}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        <div className="lg:col-span-2 space-y-4 sm:space-y-6">
          <BallFeed balls={balls} loading={false} error="" />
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
          <FanChat
            matchId={MATCH_ID}
            messages={chatMessages}
            loading={false}
            error=""
            onMessageSent={handleChatMessage}
            onOpenAuth={openAuthModal}
          />
        </div>
      </div>
    </div>
  );
}
