import { useEffect, useState } from 'react';
import { Outlet, Link } from 'react-router-dom';
import {
  LogOut,
  User as UserIcon,
  Home,
  Trophy,
  Sparkles,
  MessageSquare,
  Tv,
  Search,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import AuthModal from '../components/AuthModal';
import { FUNKY_AVATARS, getUserAvatar, setUserAvatar } from '../utils/avatars';

const NAV_ITEMS = [
  { id: 'live', label: 'Home', icon: Home },
  { id: 'schedule', label: 'Match Schedule', icon: Tv, badge: '1' },
  { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { id: 'ask', label: 'Ask Match', icon: Sparkles },
  { id: 'chat', label: 'Fan Chat', icon: MessageSquare },
];

const SEARCH_TARGETS = [
  { label: 'India — Live Scoreboard', tab: 'live', keywords: 'india live score' },
  { label: 'Match Schedule (Past & Future Matches)', tab: 'schedule', keywords: 'schedule past future upcoming england eng south africa sa new zealand nz sri lanka sl bangladesh ban afghanistan afg west indies wi australia aus' },
  { label: 'Full Scorecard (1st & 2nd Innings)', tab: 'scorecard', keywords: 'scorecard batting bowling extras' },
  { label: 'Ball-by-Ball Commentary', tab: 'commentary', keywords: 'commentary over balls feed' },
  { label: 'Squads & Playing XI', tab: 'squads', keywords: 'squads players xi virat kohli rohit sharma bumrah starc cummins buttler rabada williamson' },
  { label: 'Predict & Win / Leaderboard', tab: 'predictions', keywords: 'predict leaderboard points rank' },
  { label: 'Ask the Match AI Assistant', tab: 'ask', keywords: 'ask ai question voice' },
  { label: 'Live Fan Chat', tab: 'chat', keywords: 'chat fans crowd messages' },
];

export default function MainLayout() {
  const { isAuthenticated, user, logout } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeNav, setActiveNav] = useState('live');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [selectedAvatar, setSelectedAvatar] = useState('');
  const [connectionStatus, setConnectionStatus] = useState('live');

  useEffect(() => {
    const onTabChanged = (e) => {
      if (e.detail) {
        setActiveNav(e.detail);
      }
    };
    const onConnectionChanged = (e) => {
      if (e.detail) {
        setConnectionStatus(e.detail);
      }
    };
    window.addEventListener('kb:tab-changed', onTabChanged);
    window.addEventListener('kb:connection-status', onConnectionChanged);
    return () => {
      window.removeEventListener('kb:tab-changed', onTabChanged);
      window.removeEventListener('kb:connection-status', onConnectionChanged);
    };
  }, []);

  const handleSelectSection = (sectionId) => {
    setActiveNav(sectionId);
    setMobileMenuOpen(false);
    setSearchOpen(false);
    window.dispatchEvent(new CustomEvent('kb:select-tab', { detail: sectionId }));
  };

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const searchMatches = normalizedSearch
    ? SEARCH_TARGETS.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedSearch) ||
          item.keywords.includes(normalizedSearch)
      )
    : [];

  return (
    <div className="min-h-screen flex bg-[#070D12] text-[#F5F7FA]">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary Sidebar"
        className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-white/[0.08] bg-[#0A1118] px-4 py-5 justify-between sticky top-0 h-screen"
      >
        <div className="space-y-6">
          <Link to="/" className="flex items-center justify-center px-2">
            <img
              src="/images/krikbuzz-logo.png"
              alt="Krikbuzz Live"
              className="w-40 h-auto max-h-24 object-contain"
            />
          </Link>

          <nav className="space-y-1.5" aria-label="Main Navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectSection(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition ${
                    isActive
                      ? 'bg-[#00E676] text-[#05120B] font-semibold shadow-[0_0_20px_rgba(0,230,118,0.28)]'
                      : 'text-[#A8B3C2] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        isActive ? 'bg-[#05120B]/20 text-[#05120B]' : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/15 via-[#101B25] to-[#0D151D] p-3.5 space-y-3">
            <div className="flex items-start gap-2.5">
              <img
                src="/images/trophy.png"
                alt="Predict & Win Trophy"
                className="w-12 h-12 object-contain shrink-0 drop-shadow-[0_4px_12px_rgba(251,191,36,0.35)]"
              />
              <div className="min-w-0">
                <div className="text-xs font-bold text-white">Predict &amp; Win!</div>
                <p className="text-[11px] text-[#A8B3C2] leading-snug mt-0.5">
                  Test your cricket knowledge and earn points!
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                handleSelectSection('predictions');
                if (!isAuthenticated) {
                  setAuthModalOpen(true);
                }
              }}
              className="w-full py-2 rounded-full bg-[#00E676] hover:bg-[#00C853] text-[#05120B] text-xs font-bold transition shadow-[0_0_14px_rgba(0,230,118,0.28)]"
            >
              {isAuthenticated ? 'Predict Now →' : 'Join Now →'}
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-4 border-t border-white/[0.08]">
          {isAuthenticated ? (
            <>
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 px-2 py-2 rounded-xl bg-[#101B25] border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setAvatarPickerOpen((v) => !v)}
                    title="Choose your avatar"
                    aria-label="Choose your avatar"
                    className="w-9 h-9 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-base hover:scale-105 transition shrink-0"
                  >
                    {selectedAvatar || getUserAvatar(user?.name)}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">{user?.name}</div>
                    <div className="text-[11px] text-[#A8B3C2] capitalize">{user?.role || 'Fan'}</div>
                  </div>
                </div>
                {avatarPickerOpen && (
                  <div className="grid grid-cols-4 gap-1.5 p-2 rounded-xl bg-[#101B25] border border-white/10">
                    {FUNKY_AVATARS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setUserAvatar(user?.name, emoji);
                          setSelectedAvatar(emoji);
                          setAvatarPickerOpen(false);
                        }}
                        className="h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-base transition"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-white/[0.1] hover:border-white/20 text-xs font-medium text-[#A8B3C2] hover:text-white transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="w-full py-2.5 rounded-xl bg-[#00E676] hover:bg-[#00C853] text-[#05120B] text-xs font-bold transition"
            >
              Sign In
            </button>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="border-b border-white/[0.08] bg-[#0D151D]/90 backdrop-blur sticky top-0 z-20">
          <div className="max-w-7xl mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label="Toggle navigation menu"
                className="p-2 rounded-lg border border-white/[0.08] text-[#A8B3C2] hover:text-white"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
              <Link to="/" className="flex items-center">
                <img
                  src="/images/krikbuzz-logo.png"
                  alt="Krikbuzz Live"
                  className="h-9 w-auto object-contain"
                />
              </Link>
            </div>

            <form
              className="hidden sm:flex items-center flex-1 max-w-md relative"
              onSubmit={(e) => {
                e.preventDefault();
                if (searchMatches.length > 0) {
                  handleSelectSection(searchMatches[0].tab);
                  setSearchQuery('');
                  setSearchOpen(false);
                }
              }}
            >
              <Search className="w-4 h-4 text-[#A8B3C2] absolute left-3 pointer-events-none" />
              <input
                id="header-match-search"
                name="search"
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search matches, teams, sections..."
                aria-label="Search matches and teams"
                className="w-full rounded-xl border border-white/[0.08] bg-[#101B25] pl-9 pr-3 py-1.5 text-xs sm:text-sm text-white placeholder-[#A8B3C2]/70 focus:outline-none focus:border-[#00E676]"
              />
              {searchOpen && normalizedSearch && (
                <div className="absolute top-full left-0 right-0 mt-1.5 rounded-xl border border-white/15 bg-[#0D151D] shadow-2xl overflow-hidden z-30">
                  {searchMatches.length === 0 ? (
                    <div className="px-3.5 py-2.5 text-xs text-[#A8B3C2]">
                      No matching section or team found.
                    </div>
                  ) : (
                    searchMatches.map((item) => (
                      <button
                        key={item.tab}
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectSection(item.tab);
                          setSearchQuery('');
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs text-slate-200 hover:bg-[#00E676]/15 hover:text-[#00E676] transition flex items-center justify-between"
                      >
                        <span>{item.label}</span>
                        <span className="text-[10px] uppercase tracking-wider text-[#A8B3C2]">
                          Jump →
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </form>

            <div className="flex items-center gap-2.5">
              {connectionStatus === 'live' ? (
                <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2.5 py-1 text-xs font-semibold text-[#00E676]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00E676] animate-pulse" />
                  Live
                </span>
              ) : (
                <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/30 px-2.5 py-1 text-xs font-semibold text-amber-300">
                  {connectionStatus === 'reconnecting' ? 'Reconnecting' : 'Offline'}
                </span>
              )}

              {isAuthenticated ? (
                <div className="flex items-center gap-2 lg:hidden">
                  <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-300 bg-[#101B25] px-2.5 py-1.5 rounded-lg border border-white/[0.08]">
                    <UserIcon className="w-3.5 h-3.5 text-[#00E676]" />
                    <span className="font-medium">{user?.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.1] text-xs font-medium text-slate-200"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="lg:hidden px-3.5 py-1.5 rounded-lg bg-[#00E676] hover:bg-[#00C853] text-[#05120B] text-xs font-bold transition"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-white/[0.08] bg-[#0D151D] px-3 py-3 space-y-2">
              <form
                className="relative"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (searchMatches.length > 0) {
                    handleSelectSection(searchMatches[0].tab);
                    setSearchQuery('');
                  }
                }}
              >
                <Search className="w-4 h-4 text-[#A8B3C2] absolute left-3 top-2.5 pointer-events-none" />
                <input
                  id="mobile-match-search"
                  name="mobile-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search teams, squads, chat..."
                  aria-label="Mobile search matches and teams"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#101B25] pl-9 pr-3 py-2 text-xs text-white placeholder-[#A8B3C2]/70 focus:outline-none focus:border-[#00E676]"
                />
                {normalizedSearch && (
                  <div className="mt-1 rounded-xl border border-white/15 bg-[#101B25] overflow-hidden">
                    {searchMatches.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-[#A8B3C2]">No match found.</div>
                    ) : (
                      searchMatches.map((item) => (
                        <button
                          key={item.tab}
                          type="button"
                          onClick={() => {
                            handleSelectSection(item.tab);
                            setSearchQuery('');
                          }}
                          className="w-full text-left px-3 py-2 text-xs text-slate-200 hover:bg-[#00E676]/15 hover:text-[#00E676]"
                        >
                          {item.label}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </form>
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectSection(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium ${
                      activeNav === item.id
                        ? 'bg-[#00E676] text-[#05120B] font-semibold'
                        : 'text-[#A8B3C2] hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-6 pb-20 lg:pb-8">
          <Outlet context={{ openAuthModal: () => setAuthModalOpen(true) }} />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Quick Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-20 border-t border-white/[0.08] bg-[#0D151D]/95 backdrop-blur px-2 py-1.5 flex items-center justify-around"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectSection(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg text-[10px] font-medium ${
                isActive ? 'text-[#00E676]' : 'text-[#A8B3C2]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}
