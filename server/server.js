const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

// The root local-dev commands may run without a copied server/.env file. Supply
// a predictable, local-only signing key in that mode; production still requires
// an explicitly configured JWT_SECRET.
if (process.env.VHE_LOCAL_DEV === 'true' && !String(process.env.JWT_SECRET || '').trim()) {
  process.env.JWT_SECRET = 'local-development-only-replace-this-secret-123456';
  console.warn('[Development] JWT_SECRET is unset; using the built-in local-only development key.');
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const { connectDB, closeDB, getDBStatus } = require('./config/db');
const { connectQuoteDB, closeQuoteDB } = require('./config/quoteDb');
require('./models'); // Register Mongoose models
const rateLimit = require('express-rate-limit');
const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const brokerRoutes = require('./routes/brokerRoutes');
const vehicleRoutes = require('./routes/vehicleRoutes');
const routeRoutes = require('./routes/routeRoutes');
const quoteRoutes = require('./routes/quoteRoutes');
const loadRoutes = require('./routes/loadRoutes');
const lrPartyRoutes = require('./routes/lrPartyRoutes');
const lrBrokerRoutes = require('./routes/lrBrokerRoutes');
const partyRoutes = require('./routes/partyRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const adminRoutes = require('./routes/adminRoutes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

// ── Startup Security Validation ──
const isProduction = process.env.NODE_ENV === 'production';
const startupErrors = [];

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
  startupErrors.push('JWT_SECRET is missing or shorter than 32 characters in environment variables.');
}

if (isProduction) {
  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    startupErrors.push('MONGODB_URI is required in production.');
  }
  if (!process.env.CORS_ORIGIN || !process.env.CORS_ORIGIN.trim()) {
    startupErrors.push('CORS_ORIGIN is required in production.');
  }
}

if (process.env.VHE_LOCAL_DEV === 'true') {
  for (const key of ['MONGODB_URI', 'VHEQ_MONGODB_URI']) {
    const uri = String(process.env[key] || '').trim();
    if (!uri) continue;
    let hostname = '';
    try { hostname = new URL(uri).hostname.toLowerCase(); } catch (_) { /* mongoose reports malformed URIs */ }
    if (!['localhost', '127.0.0.1', '::1'].includes(hostname)) {
      startupErrors.push(`${key} must point to localhost during root-script local development. Use a local development database; remote MongoDB connections are blocked.`);
    }
  }
}

if (startupErrors.length > 0) {
  console.error('[FATAL] Server startup validation failed:');
  startupErrors.forEach((err) => console.error(`  - ${err}`));
  process.exit(1);
}

const app = express();
const PORT = process.env.PORT || 5000;

const logDevelopmentRuntime = () => {
  if (process.env.VHE_LOCAL_DEV !== 'true') return;

  const projectRoot = path.resolve(__dirname, '..');
  const mongoUri = String(process.env.MONGODB_URI || '').trim();
  let database = 'unconfigured/offline';
  if (mongoUri) {
    try {
      const host = new URL(mongoUri).hostname.toLowerCase();
      const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host);
      database = `${isLocal ? 'local' : 'non-local'} (${getDBStatus()})`;
    } catch (_) {
      database = 'invalid configuration';
    }
  }

  console.log(`[VHE Development] Worktree: ${projectRoot}`);
  console.log(`[VHE Development] Backend Source: ${__dirname}`);
  console.log(`[VHE Development] Frontend Source: ${projectRoot}`);
  console.log(`[VHE Development] Backend URL: http://localhost:${PORT}`);
  console.log('[VHE Development] Frontend URL: http://localhost:5173');
  console.log(`[VHE Development] Database: ${database}`);
};

// Enable reverse proxy trust (1 hop) for Render / cloud deployments so rate limiters inspect real client IP
app.set('trust proxy', 1);

// ── Security Headers ──
// Helmet defaults with HSTS enforced in production (365 days + includeSubDomains + preload)
app.use(
  helmet({
    hsts: isProduction
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false,
  })
);

// ── CORS Configuration ──
// Rule:
// 1. Packaged Electron apps (file:// origin) send Origin: "null" or no Origin header.
//    Allowed safely because all sensitive endpoints mandate Bearer JWT (no cookie CSRF vector).
// 2. Non-browser clients (curl, mobile apps, test scripts) send no Origin header (allowed).
// 3. Browser-based origins must match CORS_ORIGIN.
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin or origin === 'null' (packaged desktop Electron execution)
      if (!origin || origin === 'null') {
        return callback(null, true);
      }
      if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsErr = new Error(`CORS origin not allowed: ${origin}`);
      corsErr.statusCode = 403;
      return callback(corsErr);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ── General API Rate Limiting (300 requests / 15 minutes per IP) ──
// Load-test overrides are accepted only outside production and are never
// exposed as a request/header bypass. Production remains fixed at 300.
const apiRateLimitMax = isProduction
  ? 300
  : Math.max(1, Number(process.env.API_RATE_LIMIT_MAX || 300));
const apiRateLimitWindowMs = isProduction
  ? 15 * 60 * 1000
  : Math.max(1000, Number(process.env.API_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000));
const generalApiLimiter = rateLimit({
  windowMs: apiRateLimitWindowMs,
  max: apiRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      message: 'Too many requests from this IP, please try again after 15 minutes.',
      statusCode: 429,
    },
  },
  skip: (req) => req.path === '/api/v1/health' || req.method === 'OPTIONS',
});

// ── Request Logging ──
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// ── Body Parsing (100kb limit) ──
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── Mount General Rate Limiter on API routes ──
app.use('/api', generalApiLimiter);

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
app.use('/api/v1/vhe-q', quoteRoutes);
app.use('/api/v1/parties', partyRoutes);
app.use('/api/v1/loads', loadRoutes);
app.use('/api/v1/lr-parties', lrPartyRoutes);
app.use('/api/v1/lr-brokers', lrBrokerRoutes);
app.use('/api/v1/employees', employeeRoutes);
app.use('/api/v1/admins', adminRoutes);

// ── 404 & Centralized Error Handlers ──
app.use(notFoundHandler);
app.use(errorHandler);

// ── Server Startup ──
let server;

const startServer = async () => {
  // Connect to DB (or mark unconfigured gracefully)
  await connectDB();
  await connectQuoteDB();

  server = app.listen(PORT, () => {
    logDevelopmentRuntime();
    console.log(`[TBMS Server] Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`[TBMS Server] Backend server running on port ${PORT}`);
    console.log(`[TBMS Server] Health check available at: http://localhost:${PORT}/api/v1/health`);

    // ── Render Free Tier Keep-Alive Self-Ping (Every 14m) ──
    const renderUrl = process.env.RENDER_EXTERNAL_URL;
    if (renderUrl) {
      const pingUrl = `${renderUrl.replace(/\/+$/, '')}/api/v1/health`;
      const FOURTEEN_MINUTES = 14 * 60 * 1000;
      const client = pingUrl.startsWith('https') ? require('https') : require('http');

      console.log(`[TBMS Keep-Alive] Self-ping active for ${pingUrl} every 14 minutes.`);

      const pingTimer = setInterval(() => {
        try {
          const req = client.get(pingUrl, (res) => {
            res.resume(); // Drain stream to prevent memory leak
          });
          req.on('error', (err) => {
            console.warn(`[TBMS Keep-Alive] Ping warning: ${err.message}`);
          });
        } catch (err) {
          console.warn(`[TBMS Keep-Alive] Execution warning: ${err.message}`);
        }
      }, FOURTEEN_MINUTES);

      if (pingTimer.unref) pingTimer.unref();
    }
  });
  server.on('error', (err) => {
    const message = err.code === 'EADDRINUSE'
      ? `Port ${PORT} is already in use. Stop the process using this port or configure the local services consistently before retrying.`
      : `Backend failed to listen on port ${PORT}: ${err.message}`;
    console.error(`[FATAL] ${message}`);
    process.exitCode = 1;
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
      await closeQuoteDB();
      console.log('[TBMS Server] Process terminated safely.');
      process.exit(0);
    });
  } else {
    await closeDB();
    await closeQuoteDB();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

module.exports = app;

