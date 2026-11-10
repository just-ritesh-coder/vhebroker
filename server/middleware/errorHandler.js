/**
 * 404 Handler for undefined API routes
 */
const notFoundHandler = (req, res, next) => {
  res.status(404).json({
    success: false,
    error: {
      message: `Endpoint not found: ${req.method} ${req.originalUrl}`,
      statusCode: 404,
    },
  });
};

/**
 * Centralized Global Error Handler
 */
const errorHandler = (err, req, res, next) => {
  const isCorsError = err.message && err.message.startsWith('CORS origin not allowed');
  const statusCode = err.statusCode || (isCorsError ? 403 : (res.statusCode === 200 ? 500 : res.statusCode));

  console.error(`[Error] ${req.method} ${req.originalUrl}:`, err.message || err);

  // In production, do not leak internal 5xx exception messages or stack traces
  let clientMessage = err.message || 'Internal Server Error';
  if (process.env.NODE_ENV === 'production' && statusCode >= 500) {
    clientMessage = 'Internal Server Error';
  }

  res.status(statusCode).json({
    success: false,
    error: {
      message: clientMessage,
      statusCode,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
};

module.exports = {
  notFoundHandler,
  errorHandler,
};

