import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HomePage from '../pages/HomePage';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useOutletContext: () => ({ openAuthModal: vi.fn() }),
  };
});

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: null, token: null, isAdmin: false }),
}));

vi.mock('../hooks/useMatchSocket', () => ({
  useMatchSocket: () => ({ connectionStatus: 'live' }),
}));

vi.mock('../services/api', () => ({
  getMatchesApi: vi.fn().mockResolvedValue({ matches: [], schedule: null }),
  getMatchApi: vi.fn().mockResolvedValue({
    match: {
      matchId: 'demo',
      title: 'India vs Australia — Live Demo Match',
      status: 'live',
      currentInnings: 1,
      battingTeam: 'IND',
      bowlingTeam: 'AUS',
      teamA: { name: 'India', shortName: 'IND' },
      teamB: { name: 'Australia', shortName: 'AUS' },
      scoreboard: { runs: 10, wickets: 0, legalBalls: 6, overs: '1.0', runRate: 10 },
      inningsStats: [],
      squads: { IND: [], AUS: [] },
    },
  }),
  getMatchBallsApi: vi.fn().mockResolvedValue({ balls: [] }),
  getLeaderboardApi: vi.fn().mockResolvedValue({ leaderboard: [] }),
  getMyPredictionsApi: vi.fn().mockResolvedValue({ predictions: [] }),
  getChatMessagesApi: vi.fn().mockResolvedValue({ messages: [] }),
  askMatchApi: vi.fn(),
  postChatMessageApi: vi.fn(),
  submitPredictionApi: vi.fn(),
}));

describe('Match Tabs WAI-ARIA Accessibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function renderHome() {
    return render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );
  }

  it('renders all 7 tabs with proper WAI-ARIA roles, relationships, and initial selection', async () => {
    renderHome();
    const tablist = await screen.findByRole('tablist', { name: 'Match Sections' });
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(7);

    const liveTab = screen.getByRole('tab', { name: 'Live' });
    expect(liveTab).toHaveAttribute('aria-selected', 'true');
    expect(liveTab).toHaveAttribute('tabindex', '0');
    expect(liveTab).toHaveAttribute('aria-controls', 'tabpanel-live');

    const scorecardTab = screen.getByRole('tab', { name: 'Scorecard' });
    expect(scorecardTab).toHaveAttribute('aria-selected', 'false');
    expect(scorecardTab).toHaveAttribute('tabindex', '-1');

    const panel = screen.getByRole('tabpanel');
    expect(panel).toHaveAttribute('id', 'tabpanel-live');
    expect(panel).toHaveAttribute('aria-labelledby', 'tab-live');
  });

  it('supports ArrowRight, ArrowLeft, Home, End, wrapping, and focus sync', async () => {
    renderHome();
    const liveTab = await screen.findByRole('tab', { name: 'Live' });
    liveTab.focus();
    expect(document.activeElement).toBe(liveTab);

    // ArrowRight -> Scorecard
    fireEvent.keyDown(liveTab, { key: 'ArrowRight' });
    const scorecardTab = screen.getByRole('tab', { name: 'Scorecard' });
    expect(scorecardTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(scorecardTab);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'tabpanel-scorecard');

    // ArrowLeft -> wraps back to Live
    fireEvent.keyDown(scorecardTab, { key: 'ArrowLeft' });
    expect(liveTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(liveTab);

    // ArrowLeft from first tab -> wraps to Ask AI (last tab)
    fireEvent.keyDown(liveTab, { key: 'ArrowLeft' });
    const askTab = screen.getByRole('tab', { name: 'Ask AI' });
    expect(askTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(askTab);

    // ArrowRight from last tab -> wraps to Live (first tab)
    fireEvent.keyDown(askTab, { key: 'ArrowRight' });
    expect(liveTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(liveTab);

    // End -> Ask AI
    fireEvent.keyDown(liveTab, { key: 'End' });
    expect(askTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(askTab);

    // Home -> Live
    fireEvent.keyDown(askTab, { key: 'Home' });
    expect(liveTab).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(liveTab);
  });

  it('preserves mouse click tab switching', async () => {
    renderHome();
    const squadsTab = await screen.findByRole('tab', { name: 'Squads' });
    fireEvent.click(squadsTab);
    await waitFor(() => {
      expect(squadsTab).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'tabpanel-squads');
    });
  });
});
