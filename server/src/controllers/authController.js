import { signupSchema, loginSchema } from '../validators/authValidators.js';
import { signupUser, loginUser } from '../services/authService.js';

export async function signup(req, res, next) {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          message: parsed.error.issues[0]?.message || 'Validation failed',
          status: 400,
          details: parsed.error.issues.map((i) => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        },
      });
    }

    const result = await signupUser(parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: {
          message: parsed.error.issues[0]?.message || 'Validation failed',
          status: 400,
          details: parsed.error.issues.map((i) => ({
            field: i.path.join('.'),
            message: i.message,
          })),
        },
      });
    }

    const result = await loginUser(parsed.data);
    return res.status(200).json(result);
  } catch (err) {
    return next(err);
  }
}
