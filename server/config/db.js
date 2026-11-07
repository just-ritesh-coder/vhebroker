const mongoose = require('mongoose');

let connectionStatus = 'unconfigured';

/**
 * Connect to MongoDB Atlas using Mongoose
 */
const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri || uri.trim() === '') {
    connectionStatus = 'unconfigured';
    console.warn('[MongoDB] MONGODB_URI is not configured in environment variables. Database features will remain offline.');
    return;
  }

  try {
    connectionStatus = 'connecting';
    console.log('[MongoDB] Attempting to connect to database...');

    mongoose.connection.on('connected', () => {
      connectionStatus = 'connected';
      console.log('[MongoDB] Connected successfully to MongoDB Atlas.');
    });

    mongoose.connection.on('error', (err) => {
      connectionStatus = 'error';
      console.error('[MongoDB] Connection error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      connectionStatus = 'disconnected';
      console.warn('[MongoDB] Disconnected from MongoDB Atlas.');
    });

    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
  } catch (error) {
    connectionStatus = 'error';
    console.error('[MongoDB] Initial connection failed:', error.message);
  }
};

/**
 * Returns human-readable status for health checks
 */
const getDBStatus = () => {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  if (!process.env.MONGODB_URI || process.env.MONGODB_URI.trim() === '') {
    return 'unconfigured';
  }

  return states[mongoose.connection.readyState] || connectionStatus;
};

/**
 * Graceful database disconnect
 */
const closeDB = async () => {
  try {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('[MongoDB] Connection closed through app termination.');
    }
  } catch (err) {
    console.error('[MongoDB] Error during connection close:', err.message);
  }
};

module.exports = {
  connectDB,
  getDBStatus,
  closeDB,
};

