import mongoose from 'mongoose';

const matchHistorySchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      default: 'demo',
    },
    matchCycleId: {
      type: Number,
      required: true,
    },
    matchNumber: {
      type: Number,
      default: 1,
    },
    title: {
      type: String,
      required: true,
    },
    venue: {
      type: String,
      default: 'Narendra Modi Stadium, Ahmedabad',
    },
    teamA: {
      name: { type: String, required: true },
      shortName: { type: String, required: true },
    },
    teamB: {
      name: { type: String, required: true },
      shortName: { type: String, required: true },
    },
    toss: {
      winner: { type: String, default: null },
      decision: { type: String, default: null },
    },
    firstInningsScore: {
      battingTeam: { type: String, default: '' },
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      overs: { type: String, default: '0.0' },
    },
    secondInningsScore: {
      battingTeam: { type: String, default: '' },
      runs: { type: Number, default: 0 },
      wickets: { type: Number, default: 0 },
      overs: { type: String, default: '0.0' },
    },
    winner: {
      type: String,
      required: true,
    },
    playerOfTheMatch: {
      name: { type: String, default: '' },
      summary: { type: String, default: '' },
    },
    inningsSummaries: {
      type: [mongoose.Schema.Types.Mixed],
      default: () => [],
    },
    completedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

matchHistorySchema.index({ matchId: 1, matchCycleId: 1 }, { unique: true });
matchHistorySchema.index({ completedAt: -1 });

const MatchHistory = mongoose.model('MatchHistory', matchHistorySchema);

export default MatchHistory;
