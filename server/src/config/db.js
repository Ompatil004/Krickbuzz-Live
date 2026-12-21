import mongoose from 'mongoose';

/**
 * Connects to MongoDB using Mongoose and attaches connection event listeners.
 * Exits the process with a clear error message if the initial connection fails.
 *
 * @param {string} uri - MongoDB connection string
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDatabase(uri) {
  mongoose.connection.on('error', (err) => {
    console.error(`[MongoDB] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected from database');
  });

  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`[MongoDB] Connected to ${conn.connection.host}:${conn.connection.port}/${conn.connection.name}`);
    return conn;
  } catch (err) {
    console.error(`[MongoDB] Failed to connect to "${uri}": ${err.message}`);
    throw err;
  }
}
