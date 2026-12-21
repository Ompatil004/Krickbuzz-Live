import ChatMessage from '../models/ChatMessage.js';
import Match from '../models/Match.js';
import { checkChatRateLimit } from './rateLimitService.js';
import { moderateChatMessage } from '../ai/moderationService.js';
import { matchHub } from '../websocket/matchHub.js';

function createHttpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export async function sendChatMessage({ userId, userName, matchId, text }) {
  const match = await Match.findOne({ matchId }).select('matchId').lean();
  if (!match) {
    throw createHttpError(`Match "${matchId}" not found`, 404);
  }

  // Rate limit BEFORE calling Gemini moderation
  const rate = checkChatRateLimit(userId, matchId);
  if (!rate.allowed) {
    throw createHttpError(
      `Rate limit exceeded. Please wait ${rate.retryAfterSeconds} seconds before sending another message.`,
      429
    );
  }

  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    throw createHttpError('Your message was blocked by moderation.', 422);
  }

  const doc = await ChatMessage.create({
    userId,
    matchId,
    text,
    moderationStatus: 'approved',
  });

  const formatted = {
    id: doc._id.toString(),
    userId: userId.toString(),
    name: userName,
    text: doc.text,
    createdAt: doc.createdAt.toISOString(),
  };

  matchHub.broadcastChatMessage(matchId, formatted);

  return formatted;
}

export async function getRecentChatMessages(matchId, { limit = 50, before } = {}) {
  const match = await Match.findOne({ matchId }).select('matchId').lean();
  if (!match) {
    throw createHttpError(`Match "${matchId}" not found`, 404);
  }

  const query = {
    matchId,
    moderationStatus: 'approved',
  };

  if (before) {
    query.createdAt = { $lt: new Date(before) };
  }

  const docs = await ChatMessage.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .populate('userId', 'name')
    .lean();

  // Return in chronological order (oldest -> newest)
  return docs.reverse().map((doc) => ({
    id: doc._id.toString(),
    userId: doc.userId?._id?.toString() || doc.userId?.toString(),
    name: doc.userId?.name || 'Fan',
    text: doc.text,
    createdAt: doc.createdAt.toISOString(),
  }));
}
