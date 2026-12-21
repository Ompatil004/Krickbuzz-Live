import { verifyToken } from '../services/authService.js';
import User from '../models/User.js';

export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        error: {
          message: 'Authentication required',
          status: 401,
        },
      });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({
        error: {
          message: 'Authentication required',
          status: 401,
        },
      });
    }

    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      return res.status(401).json({
        error: {
          message: 'Invalid or expired token',
          status: 401,
        },
      });
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return res.status(401).json({
        error: {
          message: 'User no longer exists',
          status: 401,
        },
      });
    }

    req.user = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    return next();
  } catch (err) {
    return next(err);
  }
}
