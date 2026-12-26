const mongoose = require('mongoose');
const db = require('../config/db');
const quoteDb = require('../config/quoteDb');

const getLive = (req, res) => res.status(200).json({ success: true, data: { status: 'live' } });

const getReady = (req, res) => {
  const primary = db.getDBStatus();
  const vheq = quoteDb.getQuoteDBStatus();
  const ready = primary === 'connected' && vheq === 'connected';
  return res.status(ready ? 200 : 503).json({
    success: ready,
    data: {
      status: ready ? 'ready' : 'not_ready',
      databases: { primary, vheq },
    },
  });
};

/**
 * Health check endpoint controller
 * GET /api/v1/health
 */
const getHealth = (req, res) => {
  const dbStatus = db.getDBStatus();

  // In production, return only status and database connected/disconnected (no version, models or uptime details)
  if (process.env.NODE_ENV === 'production') {
    return res.status(200).json({
      success: true,
      data: {
        status: 'healthy',
        database: dbStatus === 'connected' ? 'connected' : 'disconnected',
      },
    });
  }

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
  getLive,
  getReady,
  getHealth,
};
