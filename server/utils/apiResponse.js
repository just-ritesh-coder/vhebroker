/**
 * Standard API Response Formatter
 */
const successResponse = (res, data = null, message = 'Success', statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
};

const errorResponse = (res, message = 'An error occurred', statusCode = 500, errors = null) => {
  return res.status(statusCode).json({
    success: false,
    error: {
      message,
      statusCode,
      ...(errors && { details: errors }),
    },
  });
};

module.exports = {
  successResponse,
  errorResponse,
};

