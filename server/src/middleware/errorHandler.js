import { env } from '../config/env.js';

/**
 * Handles requests to unknown routes.
 */
export function notFoundHandler(req, res, _next) {
  res.status(404).json({
    error: {
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      status: 404,
    },
  });
}

/**
 * Centralized Express error-handling middleware.
 */
export function errorHandler(err, _req, res, _next) {
  const status = err.statusCode || err.status || 500;
  const message = err.message || 'Internal Server Error';

  if (env.NODE_ENV !== 'test') {
    console.error(`[Error] ${status} - ${message}`, err.stack ? `\n${err.stack}` : '');
  }

  res.status(status).json({
    error: {
      message,
      status,
      ...(env.NODE_ENV === 'development' && err.stack ? { stack: err.stack } : {}),
    },
  });
}
