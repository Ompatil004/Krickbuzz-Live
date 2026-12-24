import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { sendChatMessageApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { getUserAvatar } from '../utils/avatars';

const MAX_LENGTH = 500;

export default function FanChat({
  matchId = 'demo',
  messages = [],
  loading,
  error,
  onMessageSent,
  onOpenAuth,
}) {
  const { isAuthenticated, user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const isAdmin = user?.role === 'admin';

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > MAX_LENGTH || sending || !isAuthenticated || isAdmin) {
      return;
    }

    setSending(true);
    setSendError('');

    try {
      const res = await sendChatMessageApi(matchId, trimmed);
      setText('');
      if (res.message) {
        onMessageSent?.(res.message);
      }
    } catch (err) {
      const status = err.response?.status;
      if (status === 422) {
        setSendError(err.response?.data?.message || 'Your message was blocked by moderation.');
      } else if (status === 429) {
        setSendError(
          err.response?.data?.error?.message ||
            'You are sending messages too fast. Please wait a few seconds.'
        );
      } else if (status === 503) {
        setSendError('Chat moderation is temporarily unavailable. Please try again.');
      } else {
        setSendError(
          err.response?.data?.error?.message || 'Failed to send message.'
        );
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      aria-label="Fan Chat"
      className="kb-card rounded-2xl p-4 sm:p-5 flex flex-col h-full"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#00E676]" />
          <h2 className="text-base font-bold text-white">Fan Chat</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-[#00E676] border border-emerald-400/30">
          <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse" />
          Live
        </span>
      </div>

      <div className="mt-3 flex-1 min-h-[200px] max-h-[280px] overflow-y-auto space-y-2 pr-1">
        {loading && (
          <p className="py-6 text-center text-sm text-slate-400">Loading chat...</p>
        )}
        {!loading && error && (
          <p className="py-6 text-center text-sm text-rose-400">{error}</p>
        )}
        {!loading && !error && messages.length === 0 && (
          <p className="py-6 text-center text-sm text-slate-400">
            No messages yet. Start the conversation!
          </p>
        )}
        {!loading &&
          !error &&
          messages.map((msg) => (
            <div
              key={msg.id}
              className="rounded-lg bg-slate-950/60 border border-slate-800/80 px-3 py-2 text-sm"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#00E676]">
                  <span className="w-5 h-5 rounded-full bg-white/[0.08] inline-flex items-center justify-center text-[11px]">
                    {getUserAvatar(msg.name)}
                  </span>
                  {msg.name}
                </span>
                {msg.createdAt && (
                  <span>
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>
              <p className="mt-1 text-slate-200 break-words">{msg.text}</p>
            </div>
          ))}
      </div>

      <div className="mt-3 pt-3 border-t border-slate-800">
        {!isAuthenticated ? (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Sign in as a fan to join the chat.</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition focus:outline-none focus:ring-2 focus:ring-emerald-400"
            >
              Sign In
            </button>
          </div>
        ) : isAdmin ? (
          <p className="text-xs text-slate-400">Admin accounts cannot post in fan chat.</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex gap-2">
              <input
                id="fan-chat-message"
                name="message"
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={MAX_LENGTH}
                placeholder="Cheer for your team..."
                aria-label="Chat message"
                className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send message"
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-medium transition flex items-center gap-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-400"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{text.length}/{MAX_LENGTH}</span>
              {sendError && (
                <span role="alert" className="text-rose-400">
                  {sendError}
                </span>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
