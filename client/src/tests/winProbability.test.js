import { describe, it, expect } from 'vitest';
import { calculateWinProbability } from '../components/WinProbabilityBar';

describe('calculateWinProbability', () => {
  const baseMatch = {
    teamA: { name: 'India', shortName: 'IND' },
    teamB: { name: 'Australia', shortName: 'AUS' },
    maxOvers: 20,
    status: 'live',
  };

  it('returns 50/50 when match is null', () => {
    expect(calculateWinProbability(null)).toEqual({ teamA: 50, teamB: 50 });
  });

  it('calculates first innings probability based on run pacing and wickets', () => {
    const ahead = calculateWinProbability({
      ...baseMatch,
      currentInnings: 1,
      battingTeam: 'IND',
      scoreboard: { runs: 120, wickets: 1, legalBalls: 60 },
    });
    expect(ahead.teamA).toBeGreaterThan(60);
    expect(ahead.teamA + ahead.teamB).toBe(100);

    const struggling = calculateWinProbability({
      ...baseMatch,
      currentInnings: 1,
      battingTeam: 'IND',
      scoreboard: { runs: 45, wickets: 6, legalBalls: 60 },
    });
    expect(struggling.teamA).toBeLessThan(35);
    expect(struggling.teamA + struggling.teamB).toBe(100);
  });

  it('calculates second innings chase progression', () => {
    const comfortable = calculateWinProbability({
      ...baseMatch,
      currentInnings: 2,
      battingTeam: 'AUS',
      target: 160,
      scoreboard: { runs: 120, wickets: 2, legalBalls: 90 },
    });
    expect(comfortable.teamB).toBeGreaterThan(50);
    expect(comfortable.teamA + comfortable.teamB).toBe(100);

    const steep = calculateWinProbability({
      ...baseMatch,
      currentInnings: 2,
      battingTeam: 'AUS',
      target: 200,
      scoreboard: { runs: 80, wickets: 7, legalBalls: 96 },
    });
    expect(steep.teamB).toBeLessThan(20);
  });

  it('handles completed and tied matches', () => {
    expect(
      calculateWinProbability({ ...baseMatch, status: 'completed', winner: 'IND won by 15 runs' })
    ).toEqual({ teamA: 100, teamB: 0 });

    expect(
      calculateWinProbability({ ...baseMatch, status: 'completed', winner: 'AUS won by 4 wickets' })
    ).toEqual({ teamA: 0, teamB: 100 });

    expect(
      calculateWinProbability({ ...baseMatch, status: 'completed', winner: 'Match Tied' })
    ).toEqual({ teamA: 50, teamB: 50 });
  });

  it('handles chase edge cases: zero remaining runs and zero remaining balls', () => {
    expect(
      calculateWinProbability({
        ...baseMatch,
        currentInnings: 2,
        battingTeam: 'AUS',
        target: 150,
        scoreboard: { runs: 150, wickets: 3, legalBalls: 110 },
      })
    ).toEqual({ teamA: 0, teamB: 100 });

    expect(
      calculateWinProbability({
        ...baseMatch,
        currentInnings: 2,
        battingTeam: 'AUS',
        target: 150,
        scoreboard: { runs: 140, wickets: 3, legalBalls: 120 },
      })
    ).toEqual({ teamA: 100, teamB: 0 });
  });
});
