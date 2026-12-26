import { Router } from 'express';
import {
  listMatches,
  getSchedule,
  getMatchById,
  getMatchBalls,
  simulateMatchBall,
} from '../controllers/matchController.js';
import {
  createPrediction,
  getMyPredictions,
  getMatchLeaderboard,
} from '../controllers/predictionController.js';
import {
  askMatchQuestion,
  postChatMessage,
  getChatMessages,
} from '../controllers/chatController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { requireRole } from '../middleware/roleMiddleware.js';

const router = Router();

router.get('/', listMatches);
router.get('/schedule', getSchedule);
router.get('/:id', getMatchById);
router.get('/:id/balls', getMatchBalls);
router.post('/:id/simulate', requireAuth, requireRole('admin'), simulateMatchBall);
router.post('/:id/predictions', requireAuth, requireRole('fan'), createPrediction);
router.get('/:id/predictions/me', requireAuth, getMyPredictions);
router.get('/:id/leaderboard', getMatchLeaderboard);
router.post('/:id/ask', askMatchQuestion);
router.post('/:id/chat', requireAuth, requireRole('fan'), postChatMessage);
router.get('/:id/chat', getChatMessages);

export default router;
