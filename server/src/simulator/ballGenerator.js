const BATTERS = [
  'R. Sharma',
  'S. Gill',
  'V. Kohli',
  'S. Yadav',
  'K.L. Rahul',
  'H. Pandya',
  'R. Jadeja',
];

const BOWLERS = [
  'M. Starc',
  'P. Cummins',
  'J. Hazlewood',
  'A. Zampa',
  'M. Marsh',
];

const WICKET_TYPES = ['bowled', 'caught', 'lbw', 'runout', 'stumped'];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates a realistic cricket delivery outcome.
 * Returns outcome fields; seq, over, and ballInOver are assigned by scoringService.
 */
export function generateBallOutcome({ over = 0, batter: passedBatter, bowler: passedBowler } = {}) {
  const roll = Math.random() * 100;
  const batter = passedBatter || BATTERS[over % BATTERS.length];
  const bowler = passedBowler || BOWLERS[over % BOWLERS.length];

  // Dot ball (32%)
  if (roll < 32) {
    return {
      legalDelivery: true,
      batterRuns: 0,
      extraType: null,
      extraRuns: 0,
      totalRuns: 0,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Single (28%)
  if (roll < 60) {
    return {
      legalDelivery: true,
      batterRuns: 1,
      extraType: null,
      extraRuns: 0,
      totalRuns: 1,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Double (10%)
  if (roll < 70) {
    return {
      legalDelivery: true,
      batterRuns: 2,
      extraType: null,
      extraRuns: 0,
      totalRuns: 2,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Triple (2%)
  if (roll < 72) {
    return {
      legalDelivery: true,
      batterRuns: 3,
      extraType: null,
      extraRuns: 0,
      totalRuns: 3,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Four (12%)
  if (roll < 84) {
    return {
      legalDelivery: true,
      batterRuns: 4,
      extraType: null,
      extraRuns: 0,
      totalRuns: 4,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Six (5%)
  if (roll < 89) {
    return {
      legalDelivery: true,
      batterRuns: 6,
      extraType: null,
      extraRuns: 0,
      totalRuns: 6,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Wicket (4%)
  if (roll < 93) {
    return {
      legalDelivery: true,
      batterRuns: 0,
      extraType: null,
      extraRuns: 0,
      totalRuns: 0,
      wicket: true,
      wicketType: pickRandom(WICKET_TYPES),
      batter,
      bowler,
    };
  }

  // Wide (3%)
  if (roll < 96) {
    return {
      legalDelivery: false,
      batterRuns: 0,
      extraType: 'wide',
      extraRuns: 1,
      totalRuns: 1,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // No-ball (2%)
  if (roll < 98) {
    const batterRuns = Math.random() < 0.3 ? 4 : 0;
    return {
      legalDelivery: false,
      batterRuns,
      extraType: 'noball',
      extraRuns: 1,
      totalRuns: batterRuns + 1,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Bye (1%)
  if (roll < 99) {
    return {
      legalDelivery: true,
      batterRuns: 0,
      extraType: 'bye',
      extraRuns: 1,
      totalRuns: 1,
      wicket: false,
      wicketType: null,
      batter,
      bowler,
    };
  }

  // Leg-bye (1%)
  return {
    legalDelivery: true,
    batterRuns: 0,
    extraType: 'legbye',
    extraRuns: 1,
    totalRuns: 1,
    wicket: false,
    wicketType: null,
    batter,
    bowler,
  };
}
