import { useEffect, useState } from 'react';
import { Target, Lock, CheckCircle2 } from 'lucide-react';
import { submitPredictionApi } from '../services/api';
import { useAuth } from '../context/AuthContext';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function PredictionPanel({
  matchId = 'demo',
  match,
  balls = [],
  myPredictions = [],
  onPredictionSubmitted,
  onOpenAuth,
}) {
  const { isAuthenticated, user } = useAuth();
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: null, message: '' });

  const innings = match?.currentInnings || 1;
  const cycleId = match?.matchCycleId || 1;
  const legalBalls = match?.scoreboard?.legalBalls || 0;
  const candidateOver = Math.floor(legalBalls / 6);
  const candidateStarted = balls.some(
    (b) =>
      (!b.matchCycleId || b.matchCycleId === cycleId) &&
      b.innings === innings &&
      b.over === candidateOver
  );
  const targetOver = candidateStarted ? candidateOver + 1 : candidateOver;
  const displayOver = targetOver + 1;

  const existingPrediction = myPredictions.find(
    (p) => p.innings === innings && p.over === targetOver
  );

  const maxOvers = match?.maxOvers || 20;
  const noNextOver = targetOver >= maxOvers;
  const isLocked = Boolean(existingPrediction) || match?.status !== 'live' || noNextOver;
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setFeedback({ type: null, message: '' });
  }, [targetOver, innings, cycleId]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isAuthenticated || isLocked || isAdmin) return;

    setSubmitting(true);
    setFeedback({ type: null, message: '' });

    try {
      const res = await submitPredictionApi(matchId, {
        innings,
        over: targetOver,
        bucket: selectedBucket,
      });
      setFeedback({
        type: 'success',
        message: res.message || 'Prediction submitted successfully',
      });
      onPredictionSubmitted?.(res.prediction);
    } catch (err) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        'Failed to submit prediction';
      setFeedback({ type: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Over Predictions"
      className="kb-card rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-[#00E58F]" />
          <h2 className="text-base font-bold text-white">
            Predict &amp; Win
          </h2>
          <span className="px-2.5 py-0.5 rounded-full bg-[#00E58F]/15 border border-[#00E58F]/40 text-[#00E58F] text-xs font-extrabold tracking-wide whitespace-nowrap">
            {noNextOver ? 'FINAL OVER' : `OVER ${String(displayOver).padStart(2, '0')}`}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#FFCC33]/15 border border-[#FFCC33]/35 text-[#FFCC33] text-[11px] font-semibold">
          🏆 Earn up to 10 PTS
        </span>
      </div>

      {!isAuthenticated ? (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>Sign in as a fan to predict runs in the upcoming over.</span>
          <button
            type="button"
            onClick={onOpenAuth}
            className="whitespace-nowrap shrink-0 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Sign In / Sign Up
          </button>
        </div>
      ) : isAdmin ? (
        <p className="mt-4 text-sm text-slate-400">
          Admin accounts cannot submit fan predictions.
        </p>
      ) : noNextOver ? (
        <p className="mt-4 text-sm text-[#94A3B8]">
          Final over in progress — predictions for this innings are closed.
        </p>
      ) : existingPrediction ? (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm">
          <div className="flex items-center gap-2 text-emerald-300 font-medium">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              Locked for Over {displayOver}: You predicted{' '}
              <strong>{existingPrediction.bucket}</strong> runs
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Status: {existingPrediction.status} • Points: {existingPrediction.points}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-2.5">
            {BUCKETS.map((bucket) => {
              const isSelected = selectedBucket === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  onClick={() => setSelectedBucket(bucket)}
                  disabled={isLocked || submitting}
                  className={`relative py-3.5 px-3 rounded-xl border text-center transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#00E58F] ${
                    isSelected
                      ? 'bg-[#00E58F]/15 border-[#00E58F] text-white shadow-[0_0_18px_rgba(0,229,143,0.28)] scale-[1.02]'
                      : 'bg-[#111C2E] border-[#243247] text-[#94A3B8] hover:border-white/25 hover:text-white'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-[#00E58F] text-[#05120B] text-[11px] font-bold flex items-center justify-center shadow">
                      ✓
                    </span>
                  )}
                  <div className="text-base font-extrabold">{bucket}</div>
                  <div className="text-[11px] opacity-80">runs</div>
                </button>
              );
            })}
          </div>

          <button
            type="submit"
            disabled={isLocked || submitting}
            className="w-full py-2.5 px-4 rounded-full bg-gradient-to-r from-[#00C853] to-[#00E58F] hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-[#05120B] font-bold text-sm transition flex items-center justify-center gap-2 shadow-[0_0_18px_rgba(0,229,143,0.3)] focus:outline-none focus:ring-2 focus:ring-[#00E58F]"
          >
            <Lock className="w-4 h-4" />
            {submitting ? 'Submitting...' : `Lock Prediction for Over ${displayOver}`}
          </button>
        </form>
      )}

      {feedback.message && (
        <p
          role="status"
          className={`mt-3 text-xs ${
            feedback.type === 'success' ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {feedback.message}
        </p>
      )}
    </section>
  );
}
