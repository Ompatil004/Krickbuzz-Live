import { executeMatchQuery } from '../ai/matchQueryService.js';

/**
 * Answers a fan's question strictly grounded in MongoDB match records.
 */
export async function askMatch(matchId, question) {
  const { answer } = await executeMatchQuery(matchId, question);
  return { answer };
}
