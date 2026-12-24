import { useState } from 'react';
import { Sparkles, Send } from 'lucide-react';
import { askMatchApi } from '../services/api';

const EXAMPLE_PROMPTS = [
  'Who is the top scorer?',
  'How many wickets have fallen?',
  'What is the current run rate?',
  'How many runs were scored in the last over?',
];

export default function AskMatch({ matchId = 'demo' }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function submitQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError('');
    setAnswer('');

    try {
      const res = await askMatchApi(matchId, trimmed);
      setAnswer(res.answer);
    } catch (err) {
      setError(
        err.response?.data?.error?.message || 'Unable to answer right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  return (
    <section
      aria-label="Ask the Match"
      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:p-5"
    >
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <Sparkles className="w-4 h-4 text-emerald-400" />
        <h2 className="text-base font-semibold text-slate-100">Ask the Match</h2>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {EXAMPLE_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => {
              setQuestion(prompt);
              submitQuestion(prompt);
            }}
            className="text-xs px-2.5 py-1 rounded-full border border-slate-700 bg-slate-950/70 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {prompt}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <input
          id="ask-match-question"
          name="question"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about scores, players, overs..."
          aria-label="Ask a match question"
          className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium transition flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {loading && (
        <p className="mt-3 text-xs text-slate-400">Checking match records...</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-400">
          {error}
        </p>
      )}
      {answer && !loading && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-sm text-slate-200">
          {answer}
        </div>
      )}
    </section>
  );
}
