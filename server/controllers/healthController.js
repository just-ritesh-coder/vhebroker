const mongoose = require('mongoose');
const { getDBStatus } = require('../config/db');

/**
 * Health check endpoint controller
 * GET /api/v1/health
 */
const getHealth = (req, res) => {
  const dbStatus = getDBStatus();
  const registeredModels = mongoose.modelNames();

  res.status(200).json({
    success: true,
    data: {
      status: 'healthy',
      service: 'Veer Hanuman Express TBMS Backend',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      uptime: `${Math.floor(process.uptime())}s`,
      database: {
        status: dbStatus, // "connected" only when mongoose.connection.readyState === 1
        configured: Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim()),
      },
      models: {
        count: registeredModels.length,
        registered: registeredModels,
      },
    },
  });
};

module.exports = {
  getHealth,
};
