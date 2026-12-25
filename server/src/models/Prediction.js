import mongoose from 'mongoose';

const predictionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    matchId: {
      type: String,
      required: true,
      trim: true,
    },
    matchCycleId: {
      type: Number,
      default: 1,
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
    bucket: {
      type: String,
      enum: ['0-5', '6-10', '11+'],
      required: true,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'scored'],
      default: 'pending',
    },
    actualRuns: {
      type: Number,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// One prediction per user per match cycle per innings per over
predictionSchema.index(
  { userId: 1, matchId: 1, matchCycleId: 1, innings: 1, over: 1 },
  { unique: true }
);
predictionSchema.index({ matchId: 1, matchCycleId: 1, innings: 1, over: 1, status: 1 });
predictionSchema.index({ matchId: 1, status: 1 });

const Prediction = mongoose.model('Prediction', predictionSchema);

export default Prediction;
