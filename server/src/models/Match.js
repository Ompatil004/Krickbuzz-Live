import mongoose from 'mongoose';

const teamSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, uppercase: true },
  },
  { _id: false }
);

const scoreboardSchema = new mongoose.Schema(
  {
    runs: { type: Number, default: 0, min: 0 },
    wickets: { type: Number, default: 0, min: 0, max: 10 },
    legalBalls: { type: Number, default: 0, min: 0 },
    overs: { type: String, default: '0.0' },
    runRate: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['upcoming', 'live', 'completed'],
      default: 'upcoming',
      required: true,
    },
    teamA: { type: teamSchema, required: true },
    teamB: { type: teamSchema, required: true },
    currentInnings: {
      type: Number,
      default: 1,
      min: 1,
    },
    battingTeam: {
      type: String,
      trim: true,
      default: '',
    },
    bowlingTeam: {
      type: String,
      trim: true,
      default: '',
    },
    scoreboard: {
      type: scoreboardSchema,
      default: () => ({}),
    },
    simulatorEnabled: {
      type: Boolean,
      default: false,
    },
    maxOvers: {
      type: Number,
      default: 20,
      min: 1,
    },
    target: {
      type: Number,
      default: null,
    },
    winner: {
      type: String,
      default: null,
    },
    firstInningsScore: {
      battingTeam: { type: String, default: '' },
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      overs: { type: String, default: '0.0' },
    },
    matchCycleId: {
      type: Number,
      default: 1,
    },
    scheduleIndex: {
      type: Number,
      default: 0,
    },
    matchNumber: {
      type: Number,
      default: 1,
    },
    venue: {
      type: String,
      default: 'Narendra Modi Stadium, Ahmedabad',
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    simulatorOwner: {
      type: String,
      default: null,
    },
    simulatorLeaseUntil: {
      type: Date,
      default: null,
    },
    lastSimulatedAt: {
      type: Date,
      default: null,
    },
    toss: {
      winner: { type: String, default: null },
      decision: { type: String, enum: [null, 'bat', 'bowl'], default: null },
      completed: { type: Boolean, default: false },
    },
    striker: { type: String, default: 'R. Sharma' },
    nonStriker: { type: String, default: 'S. Gill' },
    currentBowler: { type: String, default: 'M. Starc' },
    squads: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    inningsStats: {
      type: [mongoose.Schema.Types.Mixed],
      default: () => [],
    },
    inningsSummaries: {
      type: [mongoose.Schema.Types.Mixed],
      default: () => [],
    },
  },
  {
    timestamps: true,
  }
);

const Match = mongoose.model('Match', matchSchema);

export default Match;
