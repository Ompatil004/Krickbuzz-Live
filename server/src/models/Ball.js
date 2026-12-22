import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    matchCycleId: {
      type: Number,
      default: 1,
    },
    seq: {
      type: Number,
      required: true,
      min: 1,
    },
    innings: {
      type: Number,
      required: true,
      min: 1,
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ballInOver: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
    },
    legalDelivery: {
      type: Boolean,
      required: true,
      default: true,
    },
    batterRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    extraType: {
      type: String,
      enum: [null, 'none', 'wide', 'noball', 'bye', 'legbye'],
      default: null,
    },
    extraRuns: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalRuns: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    wicket: {
      type: Boolean,
      default: false,
    },
    wicketType: {
      type: String,
      enum: [null, 'none', 'bowled', 'caught', 'lbw', 'runout', 'stumped', 'hitwicket'],
      default: null,
    },
    batter: {
      type: String,
      required: true,
      trim: true,
    },
    bowler: {
      type: String,
      required: true,
      trim: true,
    },
    commentary: {
      type: String,
      default: null,
    },
    commentaryStatus: {
      type: String,
      enum: ['pending', 'processing', 'generated', 'failed', 'fallback'],
      default: 'pending',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

// Globally increasing sequence number per match
ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

const Ball = mongoose.model('Ball', ballSchema);

export default Ball;
