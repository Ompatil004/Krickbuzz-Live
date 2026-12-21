import { z } from 'zod';

export const createPredictionSchema = z.object({
  innings: z
    .number({ required_error: 'innings is required' })
    .int('innings must be an integer')
    .min(1, 'innings must be at least 1'),
  over: z
    .number({ required_error: 'over is required' })
    .int('over must be an integer')
    .min(0, 'over must be 0 or greater'),
  bucket: z.enum(['0-5', '6-10', '11+'], {
    errorMap: () => ({ message: 'bucket must be one of: 0-5, 6-10, 11+' }),
  }),
});
