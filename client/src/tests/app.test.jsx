import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import MainLayout from '../layouts/MainLayout';
import HomePage from '../pages/HomePage';
import * as api from '../services/api';
import { normalizeApiUrl, normalizeWsUrl } from '../config/env';

// Mock WebSocket
class MockWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 1;
    MockWebSocket.instances.push(this);
    setTimeout(() => this.onopen?.(), 0);
  }
  close() {
    this.readyState = 3;
  }
  emitMessage(payload) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}

globalThis.WebSocket = MockWebSocket;

const mockMatch = {
  matchId: 'demo',
  title: 'India vs Australia — Live Demo Match',
  status: 'live',
  teamA: { name: 'India', shortName: 'IND' },
  teamB: { name: 'Australia', shortName: 'AUS' },
  currentInnings: 1,
  battingTeam: 'IND',
  bowlingTeam: 'AUS',
  scoreboard: { runs: 10, wickets: 1, legalBalls: 2, overs: '0.2', runRate: 30 },
};

const mockBalls = [
  {
    matchId: 'demo',
    seq: 1,
    innings: 1,
    over: 0,
    ballInOver: 1,
    legalDelivery: true,
    batterRuns: 4,
    extraType: null,
    extraRuns: 0,
    totalRuns: 4,
    wicket: false,
    wicketType: null,
    batter: 'V. Kohli',
    bowler: 'M. Starc',
    commentary: null,
  },
];

function renderApp() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route element={<MainLayout />}>
            <Route path="/" element={<HomePage />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Krikbuzz Live Frontend', () => {
  beforeEach(() => {
    localStorage.clear();
    MockWebSocket.instances = [];
    vi.restoreAllMocks();
    vi.spyOn(api, 'getMatchApi').mockResolvedValue({ match: mockMatch });
    vi.spyOn(api, 'getMatchesApi').mockResolvedValue({ matches: [mockMatch], schedule: null });
    vi.spyOn(api, 'getMatchBallsApi').mockResolvedValue({ balls: mockBalls });
    vi.spyOn(api, 'getLeaderboardApi').mockResolvedValue({
      leaderboard: [
        { rank: 1, userId: 'u1', name: 'Fan One', points: 10, correctPredictions: 1 },
      ],
    });
    vi.spyOn(api, 'getChatMessagesApi').mockResolvedValue({ messages: [] });
    vi.spyOn(api, 'getMyPredictionsApi').mockResolvedValue({ predictions: [] });
  });

  it('renders scoreboard, ball feed, and leaderboard from API data', async () => {
    renderApp();

    await waitFor(() => {
      expect(screen.getByText('10/1')).toBeInTheDocument();
    });
    expect(screen.getByText('(0.2 ov)')).toBeInTheDocument();
    expect(screen.getByText('Fan One')).toBeInTheDocument();
    expect(screen.getByText('0.1 ov')).toBeInTheDocument();
    expect(screen.getByText('M. Starc to V. Kohli')).toBeInTheDocument();
  });

  it('handles live ball, duplicate prevention, and commentary:update over WebSocket', async () => {
    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());

    const ws = MockWebSocket.instances[0];
    expect(ws.url).toContain('matchId=demo');

    act(() => {
      ws.emitMessage({
        type: 'ball',
        matchId: 'demo',
        seq: 2,
        data: {
          innings: 1,
          over: 0,
          ballInOver: 2,
          legalDelivery: true,
          batterRuns: 6,
          extraType: null,
          extraRuns: 0,
          totalRuns: 6,
          wicket: false,
          wicketType: null,
          batter: 'V. Kohli',
          bowler: 'M. Starc',
          commentary: null,
        },
      });
      // Duplicate seq 2 should be ignored
      ws.emitMessage({
        type: 'ball',
        matchId: 'demo',
        seq: 2,
        data: {
          innings: 1,
          over: 0,
          ballInOver: 2,
          legalDelivery: true,
          batterRuns: 6,
          totalRuns: 6,
          wicket: false,
          batter: 'V. Kohli',
          bowler: 'M. Starc',
        },
      });
    });

    expect(screen.getByText('16/1')).toBeInTheDocument();

    act(() => {
      ws.emitMessage({
        type: 'commentary:update',
        matchId: 'demo',
        seq: 2,
        commentary: 'Massive six over long-on!',
      });
    });

    expect(screen.getByText('Massive six over long-on!')).toBeInTheDocument();
  });

  it('allows fan login, prediction submission, and locks after submission', async () => {
    vi.spyOn(api, 'loginApi').mockResolvedValue({
      token: 'jwt-token',
      user: { id: 'u1', name: 'Om Patil', email: 'om@example.com', role: 'fan' },
    });
    vi.spyOn(api, 'submitPredictionApi').mockResolvedValue({
      message: 'Prediction submitted successfully',
      prediction: { innings: 1, over: 1, bucket: '6-10', points: 0, status: 'pending' },
    });

    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());

    fireEvent.click(screen.getAllByText('Sign In')[0]);
    fireEvent.change(screen.getByPlaceholderText('fan@example.com'), {
      target: { value: 'om@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('••••••••'), {
      target: { value: 'SecurePassword123' },
    });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sign In' }));

    await waitFor(() => expect(screen.getAllByText('Om Patil').length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: /Lock Prediction for Over 2/i }));
    await waitFor(() =>
      expect(screen.getByText(/Locked for Over 2/i)).toBeInTheDocument()
    );
  });

  it('handles chat moderation (422) and rate limit (429) errors', async () => {
    localStorage.setItem('krikbuzz_token', 'jwt');
    localStorage.setItem(
      'krikbuzz_user',
      JSON.stringify({ id: 'u1', name: 'Om Patil', email: 'om@example.com', role: 'fan' })
    );

    vi.spyOn(api, 'sendChatMessageApi')
      .mockRejectedValueOnce({
        response: { status: 422, data: { message: 'Your message was blocked by moderation.' } },
      })
      .mockRejectedValueOnce({
        response: { status: 429, data: { error: { message: 'Rate limit exceeded.' } } },
      });

    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());

    const input = screen.getByLabelText('Chat message');
    fireEvent.change(input, { target: { value: 'bad msg' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    await waitFor(() =>
      expect(screen.getByText('Your message was blocked by moderation.')).toBeInTheDocument()
    );

    fireEvent.change(input, { target: { value: 'fast msg' } });
    fireEvent.click(screen.getByLabelText('Send message'));

    await waitFor(() =>
      expect(screen.getByText('Rate limit exceeded.')).toBeInTheDocument()
    );
  });

  it('submits Ask the Match question and displays backend answer', async () => {
    vi.spyOn(api, 'askMatchApi').mockResolvedValue({
      answer: 'V. Kohli is the top scorer with 10 runs.',
    });

    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Who is the top scorer?'));
    await waitFor(() =>
      expect(
        screen.getByText('V. Kohli is the top scorer with 10 runs.')
      ).toBeInTheDocument()
    );
  });

  it('normalizes API and WebSocket URLs and rejects missing production config', () => {
    expect(normalizeApiUrl('https://krickbuzz-live-44wt.onrender.com/', true)).toBe(
      'https://krickbuzz-live-44wt.onrender.com/api'
    );
    expect(normalizeApiUrl('https://krickbuzz-live-44wt.onrender.com/api/api/', true)).toBe(
      'https://krickbuzz-live-44wt.onrender.com/api'
    );
    expect(normalizeApiUrl('', false)).toBe('/api');
    expect(() => normalizeApiUrl('', true)).toThrow(/Missing VITE_API_URL/);

    expect(
      normalizeWsUrl('wss://krickbuzz-live-44wt.onrender.com/', '', true)
    ).toBe('wss://krickbuzz-live-44wt.onrender.com');
    expect(
      normalizeWsUrl('', 'https://krickbuzz-live-44wt.onrender.com/api', true)
    ).toBe('wss://krickbuzz-live-44wt.onrender.com');
    expect(() => normalizeWsUrl('', '', true)).toThrow(/Missing VITE_WS_URL/);
  });

  it('ScorecardTab DNB excludes bench players from 15-player squad', async () => {
    const matchWithSquads = {
      ...mockMatch,
      squads: {
        IND: [
          { name: 'R. Sharma', inPlayingXI: true },
          { name: 'S. Gill', inPlayingXI: true },
          { name: 'Y. Jaiswal', inPlayingXI: false },
        ],
        AUS: [],
      },
      inningsStats: [
        {
          inningsNumber: 1,
          batting: [{ name: 'R. Sharma', runs: 4, balls: 1, fours: 1, sixes: 0, dismissal: 'not out' }],
          bowling: [],
          extras: { wides: 0, noballs: 0, byes: 0, legbyes: 0, total: 0 },
        },
      ],
    };
    vi.spyOn(api, 'getMatchApi').mockResolvedValue({ match: matchWithSquads });

    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('tab', { name: 'Scorecard' }));

    expect(screen.getByText(/Did not bat: S\. Gill/)).toBeInTheDocument();
    expect(screen.queryByText(/Y\. Jaiswal/)).not.toBeInTheDocument();
  });

  it('displays live innings highlights (G2), wicket notification banner, voice Ask Match, and offline PWA fallback', async () => {
    // Seed offline snapshot and test offline fallback when API fails
    localStorage.setItem(
      'krikbuzz_offline_snapshot',
      JSON.stringify({
        match: mockMatch,
        balls: mockBalls,
        leaderboard: [],
        savedAt: Date.now(),
      })
    );
    const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(api, 'getMatchApi').mockRejectedValue(new Error('Network Error'));

    const { unmount } = renderApp();
    await waitFor(() =>
      expect(screen.getByText(/Offline Mode — Showing last saved scorecard/i)).toBeInTheDocument()
    );
    expect(screen.getByText('10/1')).toBeInTheDocument();
    unmount();
    onLineSpy.mockRestore();

    // Restore online API mocks + Voice Recognition + Notification mock
    vi.spyOn(api, 'getMatchApi').mockResolvedValue({ match: mockMatch });
    vi.spyOn(api, 'askMatchApi').mockResolvedValue({
      answer: 'V. Kohli scored 10 runs.',
    });

    const notifCalls = [];
    globalThis.Notification = class MockNotification {
      static permission = 'granted';
      static async requestPermission() {
        return 'granted';
      }
      constructor(title, opts) {
        notifCalls.push({ title, opts });
      }
    };

    let lastRecogInstance = null;
    globalThis.SpeechRecognition = class MockSpeechRecognition {
      constructor() {
        lastRecogInstance = this;
      }
      start() {
        this.onstart?.();
        this.onresult?.({ results: [[{ transcript: 'How many runs did Kohli score?' }]] });
      }
      stop() {
        this.onend?.();
      }
    };

    renderApp();
    await waitFor(() => expect(screen.getByText('10/1')).toBeInTheDocument());

    // Toggle Wicket Alerts ON and wait for async permission update
    fireEvent.click(screen.getByRole('button', { name: /Enable wicket alerts/i }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Disable wicket alerts/i })).toBeInTheDocument()
    );

    // Emit live wicket ball & innings summary over WebSocket
    const ws = MockWebSocket.instances[0];
    act(() => {
      ws.emitMessage({
        type: 'ball',
        matchId: 'demo',
        seq: 5,
        data: {
          innings: 1,
          over: 0,
          ballInOver: 3,
          legalDelivery: true,
          batterRuns: 0,
          extraType: null,
          extraRuns: 0,
          totalRuns: 0,
          wicket: true,
          wicketType: 'bowled',
          batter: 'R. Sharma',
          bowler: 'M. Starc',
          commentary: null,
        },
      });
      ws.emitMessage({
        type: 'innings:summary',
        matchId: 'demo',
        data: {
          inningsNumber: 1,
          battingTeam: 'IND',
          scoreText: '175/4 (20.0 ov)',
          highlights: [
            'IND posted 175/4 in 20.0 overs.',
            'Top batter: V. Kohli hit 68 off 42 balls.',
            'Bowling leader: M. Starc took 2/29.',
          ],
          generatedBy: 'ai',
        },
      });
    });

    await waitFor(() => expect(screen.getByText(/WICKET! R\. Sharma/)).toBeInTheDocument());
    expect(notifCalls.length).toBeGreaterThan(0);
    expect(screen.getByText('Top batter: V. Kohli hit 68 off 42 balls.')).toBeInTheDocument();

    // Test Voice "Ask the match" button
    fireEvent.click(screen.getByRole('button', { name: /Ask by voice/i }));
    expect(lastRecogInstance).not.toBeNull();
    await waitFor(() =>
      expect(screen.getByText('V. Kohli scored 10 runs.')).toBeInTheDocument()
    );

    delete globalThis.SpeechRecognition;
    delete globalThis.Notification;
  });

  it('renders World Cup Past/Future Schedule and dynamic non-AUS opponent squads & flags', async () => {
    const engMatch = {
      ...mockMatch,
      matchNumber: 2,
      title: 'India vs England — World Cup Live',
      venue: 'Wankhede Stadium, Mumbai',
      teamB: { name: 'England', shortName: 'ENG' },
      bowlingTeam: 'ENG',
      squads: {
        IND: [{ name: 'R. Sharma', role: 'Batter', inPlayingXI: true }],
        ENG: [{ name: 'J. Buttler', role: 'WK-Batter', isCaptain: true, inPlayingXI: true }],
      },
    };
    vi.spyOn(api, 'getMatchApi').mockResolvedValue({ match: engMatch });
    vi.spyOn(api, 'getMatchesApi').mockResolvedValue({
      matches: [engMatch],
      schedule: {
        live: engMatch,
        upcoming: [
          {
            matchNumber: 3,
            title: 'India vs South Africa — World Cup',
            venue: 'Eden Gardens, Kolkata',
            teamA: { name: 'India', shortName: 'IND' },
            teamB: { name: 'South Africa', shortName: 'SA' },
          },
        ],
        past: [
          {
            matchNumber: 1,
            matchCycleId: 1,
            venue: 'Narendra Modi Stadium, Ahmedabad',
            teamA: { name: 'India', shortName: 'IND' },
            teamB: { name: 'Australia', shortName: 'AUS' },
            firstInningsScore: { battingTeam: 'IND', runs: 190, wickets: 4, overs: '20.0' },
            secondInningsScore: { battingTeam: 'AUS', runs: 175, wickets: 9, overs: '20.0' },
            winner: 'IND won by 15 runs',
            playerOfTheMatch: { name: 'V. Kohli', summary: '75 runs' },
          },
        ],
      },
    });

    renderApp();
    await waitFor(() =>
      expect(screen.getByText('India vs England — World Cup Live')).toBeInTheDocument()
    );
    expect(screen.getByText('India World Cup Schedule')).toBeInTheDocument();
    expect(screen.getByText('South Africa')).toBeInTheDocument();
    expect(screen.getByText('IND won by 15 runs')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Squads' }));
    expect(screen.getByText('ENGLAND Squad (15)')).toBeInTheDocument();
    expect(screen.getByText('J. Buttler')).toBeInTheDocument();
  });
});
