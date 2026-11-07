const { getDBStatus } = require('../config/db');

/**
 * Health check endpoint controller
 * GET /api/v1/health
 */
const getHealth = (req, res) => {
  const dbStatus = getDBStatus();

  res.status(200).json({
    success: true,
    data: {
      status: 'healthy',
      service: 'Veer Hanuman Express TBMS Backend',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptime: `${Math.floor(process.uptime())}s`,
      database: {
        status: dbStatus,
        configured: dbStatus !== 'unconfigured',
      },
    },
  });
};

module.exports = {
  getHealth,
};

