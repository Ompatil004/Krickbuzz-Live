import { useState } from 'react';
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
  const legalBalls = match?.scoreboard?.legalBalls || 0;
  const candidateOver = Math.floor(legalBalls / 6);
  const candidateStarted = balls.some(
    (b) => b.innings === innings && b.over === candidateOver
  );
  const targetOver = candidateStarted ? candidateOver + 1 : candidateOver;

  const existingPrediction = myPredictions.find(
    (p) => p.innings === innings && p.over === targetOver
  );

  const isLocked = Boolean(existingPrediction) || match?.status !== 'live';
  const isAdmin = user?.role === 'admin';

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
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <Target className="w-4 h-4 text-emerald-400" />
          <h2 className="text-base font-semibold text-slate-100">
            Predict Over {targetOver}
          </h2>
        </div>
        <span className="text-xs text-slate-400">
          Exact: 10 pts • Adjacent: 3 pts
        </span>
      </div>

      {!isAuthenticated ? (
        <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>Sign in as a fan to predict runs in the upcoming over.</span>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            Sign In / Sign Up
          </button>
        </div>
      ) : isAdmin ? (
        <p className="mt-4 text-sm text-slate-400">
          Admin accounts cannot submit fan predictions.
        </p>
      ) : existingPrediction ? (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm">
          <div className="flex items-center gap-2 text-emerald-300 font-medium">
            <CheckCircle2 className="w-4 h-4" />
            <span>
              Locked for Over {targetOver}: You predicted{' '}
              <strong>{existingPrediction.bucket}</strong> runs
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-300">
            Status: {existingPrediction.status} • Points: {existingPrediction.points}
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((bucket) => (
              <button
                key={bucket}
                type="button"
                onClick={() => setSelectedBucket(bucket)}
                disabled={isLocked || submitting}
                className={`py-2.5 px-3 rounded-lg border text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
                  selectedBucket === bucket
                    ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300'
                    : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                {bucket} runs
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={isLocked || submitting}
            className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold text-sm transition flex items-center justify-center gap-2 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {isLocked && <Lock className="w-4 h-4" />}
            {submitting ? 'Submitting...' : `Lock Prediction for Over ${targetOver}`}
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
