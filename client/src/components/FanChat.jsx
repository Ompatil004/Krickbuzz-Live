import { useState, useRef, useEffect } from 'react';
import { MessageSquare, Send, ArrowDown } from 'lucide-react';
import { sendChatMessageApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { getUserAvatar } from '../utils/avatars';

const MAX_LENGTH = 500;
const QUICK_CHEERS = ['🔥', '🏏', '👏', '😱', 'SIX!', 'WICKET!'];

export default function FanChat({
  matchId = 'demo',
  messages = [],
  loading,
  error,
  onMessageSent,
  onOpenAuth,
  isVisible = true,
  connectionStatus = 'live',
  sectionId,
}) {
  const { isAuthenticated, user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [showJumpButton, setShowJumpButton] = useState(false);
  const listRef = useRef(null);
  const stickToBottomRef = useRef(true);
  const isProgrammaticScrollRef = useRef(false);

  function scrollToBottom() {
    const el = listRef.current;
    if (!el) return;
    isProgrammaticScrollRef.current = true;
    el.scrollTop = el.scrollHeight;
    stickToBottomRef.current = true;
    setShowJumpButton(false);
    const clearLock = () => {
      isProgrammaticScrollRef.current = false;
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(clearLock);
    } else {
      setTimeout(clearLock, 0);
    }
  }

  function handleScroll() {
    if (isProgrammaticScrollRef.current) return;
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 48;
    stickToBottomRef.current = nearBottom;
    if (nearBottom) {
      setShowJumpButton(false);
    }
  }

  useEffect(() => {
    scrollToBottom();
  }, []);

  useEffect(() => {
    if (!isVisible) return;
    if (stickToBottomRef.current) {
      scrollToBottom();
    } else if (messages.length > 0) {
      setShowJumpButton(true);
    }
  }, [messages.length, isVisible]);

  const isAdmin = user?.role === 'admin';

  async function sendText(messageText) {
    const trimmed = messageText.trim();
    if (!trimmed || trimmed.length > MAX_LENGTH || sending || !isAuthenticated || isAdmin) {
      return;
    }

    setSending(true);
    setSendError('');
    stickToBottomRef.current = true;

    try {
      const res = await sendChatMessageApi(matchId, trimmed);
      setText('');
      if (res.message) {
        onMessageSent?.(res.message);
      }
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => scrollToBottom());
      } else {
        scrollToBottom();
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
        setSendError(err.response?.data?.error?.message || 'Failed to send message.');
      }
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendText(text);
  }

  return (
    <section
      id={sectionId}
      aria-label="Fan Chat"
      className="kb-card rounded-2xl p-4 sm:p-5 flex flex-col h-full relative scroll-mt-20 scroll-mb-24"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[#00E676]" />
          <div>
            <h2 className="text-base font-bold text-white leading-tight">Fan Chat</h2>
            <p className="text-[11px] text-[#A8B3C2]">Live crowd reactions</p>
          </div>
        </div>
        {connectionStatus === 'live' ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#00E676] border border-emerald-400/30">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse" />
            Live
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30">
            {connectionStatus === 'reconnecting' ? 'Reconnecting' : 'Offline'}
          </span>
        )}
      </div>

      <div className="relative flex-1 min-h-0 flex flex-col mt-2.5">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="flex-1 min-h-[210px] max-h-[300px] overflow-y-auto space-y-1.5 pr-1"
        >
          {loading && (
            <p className="py-6 text-center text-sm text-[#A8B3C2]">Loading chat...</p>
          )}
          {!loading && error && (
            <p className="py-6 text-center text-sm text-rose-400">{error}</p>
          )}
          {!loading && !error && messages.length === 0 && (
            <p className="py-8 text-center text-sm text-[#A8B3C2]">
              No messages yet. Drop a cheer below!
            </p>
          )}
          {!loading &&
            !error &&
            messages.map((msg) => {
              const isMe = user?.name && msg.name === user.name;
              return (
                <div
                  key={msg.id}
                  className={`rounded-xl px-2.5 py-1.5 text-sm flex items-start gap-2 transition ${
                    isMe
                      ? 'bg-[#00E676]/10 border border-[#00E676]/25'
                      : 'bg-white/[0.03] border border-white/[0.05] hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-white/[0.08] border border-white/10 inline-flex items-center justify-center text-xs shrink-0 mt-0.5">
                    {getUserAvatar(msg.name)}
                  </span>
                  <div className="min-w-0 flex-1 leading-snug">
                    <div className="flex items-baseline justify-between gap-2">
                      <span
                        className={`text-xs font-bold truncate ${
                          isMe ? 'text-[#00E676]' : 'text-sky-300'
                        }`}
                      >
                        {msg.name}
                      </span>
                      {msg.createdAt && (
                        <span className="text-[10px] text-[#A8B3C2]/70 shrink-0">
                          {new Date(msg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-100 break-words mt-0.5">
                      {msg.text}
                    </p>
                  </div>
                </div>
              );
            })}
        </div>

        {showJumpButton && (
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => scrollToBottom()}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#00E676] text-[#05120B] text-[11px] font-bold shadow-lg hover:bg-[#00C853] transition"
            >
              <ArrowDown className="w-3 h-3" />
              New messages
            </button>
          </div>
        )}
      </div>

      <div className="mt-3 pt-3 border-t border-white/[0.08]">
        {!isAuthenticated ? (
          <div className="flex items-center justify-between gap-2 text-xs text-[#A8B3C2]">
            <span>Sign in as a fan to join the live chat.</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-1.5 rounded-full bg-[#00E676] hover:bg-[#00C853] text-[#05120B] font-bold transition focus:outline-none focus:ring-2 focus:ring-[#00E676]"
            >
              Sign In
            </button>
          </div>
        ) : isAdmin ? (
          <p className="text-xs text-[#A8B3C2]">Admin accounts cannot post in fan chat.</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
              {QUICK_CHEERS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={sending}
                  onClick={() => sendText(chip)}
                  className="shrink-0 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-[#00E676]/20 border border-white/10 hover:border-[#00E676]/40 text-xs font-medium text-slate-200 transition"
                >
                  {chip}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                id="fan-chat-message"
                name="message"
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={MAX_LENGTH}
                placeholder="Say something live..."
                aria-label="Chat message"
                className="flex-1 min-w-0 rounded-full border border-white/[0.12] bg-[#070D12] px-4 py-2 text-sm text-white placeholder-[#A8B3C2]/60 focus:outline-none focus:border-[#00E676]"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send message"
                className="w-9 h-9 rounded-full bg-[#00E676] hover:bg-[#00C853] disabled:opacity-45 text-[#05120B] flex items-center justify-center shrink-0 transition focus:outline-none focus:ring-2 focus:ring-[#00E676]"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[#A8B3C2]/70 px-1">
              <span>{text.length}/{MAX_LENGTH}</span>
              {sendError && (
                <span role="alert" className="text-rose-400 font-medium">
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
