import pino from 'pino';

const logger = pino();

/**
 * Global error handler middleware
 * Catches all errors and returns consistent JSON responses
 */
export function errorHandler(error, req, res, next) {
  const statusCode = error.statusCode || error.status || 500;
  const isOperationalError = error.isOperational !== false;

  logger.error({
    type: 'error',
    statusCode,
    message: error.message,
    stack: error.stack,
    requestId: req?.id,
  });

  res.status(statusCode).json({
    error: error.message || 'Internal server error',
    code: error.code || 'INTERNAL_ERROR',
    requestId: req?.id,
    // Include details in development
    ...(process.env.NODE_ENV === 'development' && {
      details: error.message,
      stack: error.stack,
    }),
  });
}

/**
 * Async route wrapper to catch errors
 * Usage: router.post('/', asyncHandler(async (req, res) => {...}))
 */
export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Custom API error class
 */
export class ApiError extends Error {
  constructor(message, statusCode = 500, code = 'API_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}
