import { useRef, useState } from 'react';
import { Send, Mic, MicOff, Volume2 } from 'lucide-react';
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
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const recognitionRef = useRef(null);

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

  function handleVoiceToggle() {
    setVoiceNotice('');
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRecognition) {
      setVoiceNotice(
        'Voice input is not supported in this browser — type or tap a suggestion above.'
      );
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'en-IN';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => setListening(true);
      recognition.onerror = () => {
        setListening(false);
        setVoiceNotice('Could not capture voice input. Please try again.');
      };
      recognition.onend = () => setListening(false);
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        setListening(false);
        if (transcript) {
          setQuestion(transcript);
          submitQuestion(transcript);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setListening(false);
      setVoiceNotice('Unable to start voice recognition right now.');
    }
  }

  function handleSpeakAnswer() {
    if (typeof window === 'undefined' || !window.speechSynthesis || !answer) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new window.SpeechSynthesisUtterance(answer);
      utterance.lang = 'en-IN';
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors
    }
  }

  return (
    <section
      aria-label="Ask the Match"
      className="kb-card rounded-2xl p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/ai-mascot.jpg"
            alt="Ask Match AI Mascot"
            className="w-10 h-10 rounded-xl object-cover border border-emerald-400/30 shrink-0"
          />
          <div>
            <h2 className="text-base font-semibold text-white">Ask the Match</h2>
            <p className="text-[11px] text-[#A8B3C2]">Ask me anything about this match</p>
          </div>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#00E676] border border-emerald-400/30">
          Live AI
        </span>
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
          placeholder={listening ? 'Listening...' : 'Ask about scores, players, overs...'}
          aria-label="Ask a match question"
          className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
        />
        <button
          type="button"
          onClick={handleVoiceToggle}
          disabled={loading}
          aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
          title={listening ? 'Stop listening' : 'Ask by voice'}
          className={`px-3 py-2 rounded-lg border text-sm transition flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-emerald-400 ${
            listening
              ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
              : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium transition flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {voiceNotice && (
        <p role="status" className="mt-2 text-xs text-amber-300">
          {voiceNotice}
        </p>
      )}
      {loading && (
        <p className="mt-3 text-xs text-slate-400">Checking match records...</p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-400">
          {error}
        </p>
      )}
      {answer && !loading && (
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/80 p-3 text-sm text-slate-200 flex items-start justify-between gap-2">
          <span>{answer}</span>
          {typeof window !== 'undefined' && 'speechSynthesis' in window && (
            <button
              type="button"
              onClick={handleSpeakAnswer}
              aria-label="Read answer aloud"
              title="Read answer aloud"
              className="shrink-0 p-1 rounded text-slate-400 hover:text-emerald-300 transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              <Volume2 className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </section>
  );
}
