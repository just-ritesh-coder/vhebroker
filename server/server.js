const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { connectDB, closeDB } = require('./config/db');
require('./models'); // Register Mongoose models
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const brokerRoutes = require('./routes/brokerRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const routeRoutes = require('./routes/routeRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

// ── Startup Security Validation ──
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
  console.error('[FATAL] JWT_SECRET is missing or shorter than 32 characters in environment variables. Server cannot start securely.');
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

// ── Security Headers ──
app.use(helmet());

// ── CORS Configuration (supports comma-separated origins) ──
const allowedOrigins = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, curl, Postman)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS origin not allowed: ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── Request Logging ──
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// ── Body Parsing ──
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// ── Root route ──
app.get('/', (req, res) => {
  res.json({
    service: 'Veer Hanuman Express TBMS API',
    version: '1.0.0',
    documentation: '/api/v1/health',
  });
});

// ── API Routes ──
app.use('/api/v1', healthRoutes);
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/brokers', brokerRoutes);
app.use('/api/v1/vehicles', vehicleRoutes);
app.use('/api/v1/routes', routeRoutes);

// ── 404 & Centralized Error Handlers ──
app.use(notFoundHandler);
app.use(errorHandler);

// ── Server Startup ──
let server;

const startServer = async () => {
  // Connect to DB (or mark unconfigured gracefully)
  await connectDB();

  server = app.listen(PORT, () => {
    console.log(`[TBMS Server] Backend server running on port ${PORT}`);
    console.log(`[TBMS Server] Health check available at: http://localhost:${PORT}/api/v1/health`);
  });
  return server;
};

if (require.main === module) {
  startServer();
}

// ── Graceful Shutdown Handling ──
const gracefulShutdown = async (signal) => {
  console.log(`\n[TBMS Server] Received ${signal}. Initiating graceful shutdown...`);
  if (server) {
    server.close(async () => {
      console.log('[TBMS Server] HTTP server closed.');
      await closeDB();
      console.log('[TBMS Server] Process terminated safely.');
      process.exit(0);
    });
  } else {
    await closeDB();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

module.exports = app;

