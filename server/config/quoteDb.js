const mongoose = require('mongoose');

let connection;

const connectQuoteDB = async () => {
  const uri = process.env.VHEQ_MONGODB_URI;
  if (!uri) {
    console.warn('[VHE-Q] VHEQ_MONGODB_URI is not configured. Quotation features are unavailable.');
    return;
  }

  connection = mongoose.createConnection(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await connection.asPromise();
    console.log('[VHE-Q] Quotation database connected.');
  } catch (error) {
    console.error('[VHE-Q] Quotation database connection failed:', error.message);
  }
};

const getQuoteDB = () => {
  if (!connection || connection.readyState !== 1) {
    const error = new Error('Quotation database is unavailable.');
    error.statusCode = 503;
    throw error;
  }
  return connection;
};

const getQuoteDBStatus = () => {
  if (!process.env.VHEQ_MONGODB_URI || !process.env.VHEQ_MONGODB_URI.trim()) return 'unconfigured';
  return connection?.readyState === 1 ? 'connected' : 'disconnected';
};

const closeQuoteDB = async () => {
  if (connection) await connection.close();
};

module.exports = { connectQuoteDB, getQuoteDB, getQuoteDBStatus, closeQuoteDB };
