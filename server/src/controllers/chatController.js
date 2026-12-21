import { z } from 'zod';
import { askMatch } from '../services/askMatchService.js';
import { sendChatMessage, getRecentChatMessages } from '../services/chatService.js';

const askSchema = z.object({
  question: z
    .string({ required_error: 'Question is required' })
    .trim()
    .min(1, 'Question cannot be empty')
    .max(300, 'Question must be at most 300 characters'),
});

const chatSchema = z.object({
  text: z
    .string({ required_error: 'Message text is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(500, 'Message must be at most 500 characters'),
});

export async function askMatchQuestion(req, res, next) {
  try {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          message: parsed.error.issues[0]?.message || 'Validation failed',
          status: 400,
        },
      });
    }

    const result = await askMatch(req.params.id, parsed.data.question);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function postChatMessage(req, res, next) {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          message: parsed.error.issues[0]?.message || 'Validation failed',
          status: 400,
        },
      });
    }

    const message = await sendChatMessage({
      userId: req.user.id,
      userName: req.user.name,
      matchId: req.params.id,
      text: parsed.data.text,
    });

    return res.status(201).json({ message });
  } catch (err) {
    if (err.statusCode === 422) {
      return res.status(422).json({ message: err.message });
    }
    return next(err);
  }
}

export async function getChatMessages(req, res, next) {
  try {
    const limitRaw = req.query.limit ? Number(req.query.limit) : 50;
    const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 50;
    const before = req.query.before ? String(req.query.before) : undefined;

    const messages = await getRecentChatMessages(req.params.id, { limit, before });
    return res.status(200).json({
      matchId: req.params.id,
      messages,
    });
  } catch (err) {
    return next(err);
  }
}
